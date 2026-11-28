// Built-in patches. Each is generated once from a template into an explicit bell.
// Templates are sound-design starting points, not measured spectra (spec 12.2, 13).
(function (root) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.BellEngine;

  const MALLETS = {
    metal: { label: 'Metal', contactDurationSeconds: 0.0003, shapeExponent: 1 },
    hardwood: { label: 'Hard wood', contactDurationSeconds: 0.001, shapeExponent: 1.5 },
    softwood: { label: 'Soft wood', contactDurationSeconds: 0.0025, shapeExponent: 2 },
    leather: { label: 'Leather', contactDurationSeconds: 0.004, shapeExponent: 2 },
    felt: { label: 'Felt', contactDurationSeconds: 0.008, shapeExponent: 2 },
    padded: { label: 'Very soft padded', contactDurationSeconds: 0.016, shapeExponent: 2.5 },
  };

  const T = [
    {
      id: 'earth', name: 'Earth', family: 'Metal bowl', seed: 'earth-1',
      blurb: 'Deep metal bowl, felt mallet, long warm tail.',
      anchor: 150, ratios: [1, 2.70, 5.20, 8.30, 11.8],
      ampsDb: [0, -5, -11, -17, -24], splits: [0.35, 0.9, 1.6, 2.4, 3.1],
      t60: 34, alpha: 0.9, stereoSpread: 0.2,
      mallet: { strengthDb: 0, contactDurationSeconds: 0.0028, shapeExponent: 2 },
      residual: { durationSeconds: 0.09, gain: 0.05, filter: { type: 'bandpass', frequencyHz: 260, q: 0.8 }, envelope: { attackSeconds: 0.002, decayT60Seconds: 0.06 } },
    },
    {
      id: 'presence', name: 'Presence', family: 'Metal bowl', seed: 'presence-1',
      blurb: 'Medium meditation bell, clear gentle attack, moderate beating.',
      anchor: 250, ratios: [1, 2.68, 5.15, 8.25, 11.9, 16.1],
      ampsDb: [0, -3, -8, -13, -19, -26], splits: [0.5, 1.1, 1.8, 2.9, 3.6, 4.4],
      t60: 19, alpha: 0.8, stereoSpread: 0.25,
      mallet: { strengthDb: 0, contactDurationSeconds: 0.0012, shapeExponent: 2 },
      residual: { durationSeconds: 0.05, gain: 0.04, filter: { type: 'bandpass', frequencyHz: 900, q: 0.9 }, envelope: { attackSeconds: 0.001, decayT60Seconds: 0.03 } },
    },
    {
      id: 'stillness', name: 'Stillness', family: 'Crystal-like bowl', seed: 'stillness-1',
      blurb: 'Crystal-inspired bowl: one dominant tone, very slow beating.',
      anchor: 320, ratios: [1, 2.75, 5.1, 8.5],
      ampsDb: [0, -15, -25, -33], splits: [0.12, 0.3, 0, 0],
      t60: 46, alpha: 1.2, stereoSpread: 0.12, memberDropDb: 0.5,
      mallet: { strengthDb: 0, contactDurationSeconds: 0.002, shapeExponent: 2 },
    },
    {
      id: 'mountain', name: 'Mountain', family: 'Temple bell-like', seed: 'mountain-1',
      blurb: 'Large temple-inspired bell, soft wooden striker, long decay.',
      anchor: 100, ratios: [1, 1.48, 2.12, 2.76, 3.9, 5.2, 6.7],
      ampsDb: [0, -2, -4, -8, -13, -18, -25], splits: [0.25, 0.4, 0.55, 0.7, 1.1, 1.5, 2.0],
      t60: 42, alpha: 0.7, stereoSpread: 0.3,
      mallet: { strengthDb: 0, contactDurationSeconds: 0.006, shapeExponent: 1.5 },
      residual: { durationSeconds: 0.16, gain: 0.08, filter: { type: 'bandpass', frequencyHz: 140, q: 0.7 }, envelope: { attackSeconds: 0.004, decayT60Seconds: 0.12 } },
    },
    {
      id: 'awakening', name: 'Awakening', family: 'Tingsha-like', seed: 'awakening-1',
      blurb: 'Tingsha-inspired: high, metallic and clear, short persistence.',
      anchor: 1480, ratios: [1, 2.71, 5.23, 8.4],
      ampsDb: [0, -7, -15, -23], splits: [6.5, 9, 13, 17],
      t60: 7, alpha: 0.9, stereoSpread: 0.35, memberDropDb: 0.8, level: 0.35,
      mallet: { strengthDb: -2, contactDurationSeconds: 0.00015, shapeExponent: 1 },
      residual: { durationSeconds: 0.02, gain: 0.03, filter: { type: 'bandpass', frequencyHz: 6000, q: 1.2 }, envelope: { attackSeconds: 0.0003, decayT60Seconds: 0.012 } },
    },
    {
      id: 'breath', name: 'Breath', family: 'Small chime', seed: 'breath-1',
      blurb: 'Delicate chime with a gentle onset and short tail, for frequent prompts.',
      anchor: 660, ratios: [1, 2.76, 5.40],
      ampsDb: [0, -13, -23], splits: [0.6, 0, 0],
      t60: 4.5, alpha: 1.0, stereoSpread: 0.15, level: 0.4,
      mallet: { strengthDb: -1, contactDurationSeconds: 0.0016, shapeExponent: 2.5 },
    },
    {
      id: 'sanctuary', name: 'Sanctuary', family: 'Tuned bronze bell', seed: 'sanctuary-1',
      blurb: 'Tuned bronze bell: hum, prime, minor tierce, quint, nominal.',
      anchor: 220, ratios: [0.5, 1, 1.2, 1.5, 2, 2.5, 3],
      labels: ['hum', 'prime', 'tierce', 'quint', 'nominal', 'superquint', 'octave nominal'],
      ampsDb: [-4, 0, -3, -9, -2, -10, -14], splits: [0.2, 0.3, 0.35, 0.5, 0.6, 0.9, 1.2],
      t60: 20, alpha: 0.6, stereoSpread: 0.22,
      mallet: { strengthDb: 0, contactDurationSeconds: 0.003, shapeExponent: 2 },
      residual: { durationSeconds: 0.06, gain: 0.04, filter: { type: 'bandpass', frequencyHz: 500, q: 0.8 }, envelope: { attackSeconds: 0.0015, decayT60Seconds: 0.04 } },
    },
    {
      id: 'moonwater', name: 'Moonwater', family: 'Imaginary hybrid', seed: 'moonwater-1',
      blurb: 'Metal-bowl spectrum with crystal purity; four groups beating at their own rates.',
      anchor: 196, ratios: [1, 2.70, 5.20, 8.30],
      ampsDb: [0, -9, -18, -26], splits: [[-0.18, 0, 0.27], 0.71, 1.33, 2.1],
      t60: 38, alpha: 1.1, stereoSpread: 0.4, memberDropDb: 0.7,
      mallet: { strengthDb: 0, contactDurationSeconds: 0.0022, shapeExponent: 2 },
    },
  ];

  const patches = T.map((t) => ({
    bell: E.generateBell(Object.assign({ notes: t.blurb }, t)),
    shaping: Object.assign({}, E.DEFAULT_SHAPING),
    mallet: Object.assign({}, t.mallet),
  }));

  const api = { MALLETS, BUILT_IN: patches };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BellPresets = api;
})(typeof self !== 'undefined' ? self : this);
