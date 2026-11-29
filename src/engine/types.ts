// The words of a bell, a mallet, shaping and a compiled plan. The engine has no DOM and no Web Audio.

export interface Complex {
  readonly re: number;
  readonly im: number;
}

export interface ModeMetadata {
  groupId?: string;
  origin?: 'generated' | 'measured';
  label?: string;
}

export interface Mode {
  id: string;
  frequencyHz: number;
  decayT60Seconds: number;
  channelCoefficients: Complex[];
  metadata?: ModeMetadata;
  /** never valid: trajectories are refused by validation */
  trajectory?: unknown;
}

export interface Residual {
  kind: 'filtered-noise';
  seed: string;
  durationSeconds: number;
  gain: number;
  filter: { type: 'bandpass'; frequencyHz: number; q?: number };
  envelope: { attackSeconds: number; decayT60Seconds: number };
}

export type Semantics =
  | { kind: 'impulse-response'; excitationConvention: 'unit-discrete-impulse' }
  | { kind: 'strike-response'; referenceTimeSeconds: number };

export interface BellMetadata {
  family?: string;
  anchorFrequencyHz?: number;
  instrumentSeed?: string;
  source?: { kind: string; author?: string; license?: string };
  acousticEnvironment?: 'dry' | 'embedded' | 'unknown';
  notes?: string;
}

export interface Bell {
  schemaVersion: 1;
  id: string;
  name: string;
  semantics: Semantics;
  channelCount: 1 | 2;
  modes: Mode[];
  residual?: Residual;
  metadata: BellMetadata;
}

export interface Mallet {
  strengthDb: number;
  contactDurationSeconds: number;
  shapeExponent: number;
}

export type RoomName = 'dry' | 'small' | 'hall' | 'temple';

/** null always means "as the bell is built" */
export interface Shaping {
  pitch: number | null;
  ring: number | null;
  highsRing: number | null;
  brightness: number | null;
  fullness: number | null;
  shimmer: number | null;
  shimmerDepth: number | null;
  imperfection: number | null;
  width: number | null;
  clack: number | null;
  room: RoomName;
  roomAmount: number;
}
export type ShapingKey = keyof Shaping;

export interface RenderLimits {
  maxSeconds?: number;
  tailThresholdDb?: number;
}

export interface Patch {
  bell: Bell;
  shaping: Partial<Shaping>;
  /** null for strike-response bells */
  mallet: Mallet | null;
  render?: RenderLimits;
}

export type Ablation = 'splitting' | 'upper' | 'excitation' | 'residual' | 'stereo' | 'room';

export interface Audition {
  muted: string[];
  solo: string[];
  ablate: Ablation[];
}

export interface Plan {
  sampleRate: number;
  channels: 1 | 2;
  modeCount: number;
  ids: string[];
  groups: string[];
  origins: string[];
  freq: Float64Array;
  t60: Float64Array;
  poleRe: Float64Array;
  poleIm: Float64Array;
  radius: Float64Array;
  /** Lre, Lim, Rre, Rim */
  gain: [Float64Array, Float64Array, Float64Array, Float64Array];
  /** amplitude after the strike, referenced to t = 0 */
  effMag: Float64Array;
  endSample: Float64Array;
  pulse: Float64Array;
  anchor: number;
  residual: Float32Array[] | null;
  warnings: string[];
  semantics: Semantics['kind'];
  truncated: boolean;
  length: number;
  peakBound: number;
  rmsEstimate: number;
}

export interface Measured {
  anchor: number;
  groupCount: number;
  ring: number;
  alpha: number;
  highsRing: number | null;
  brightness: number | null;
  shimmer: number | null;
  shimmerDepth: number | null;
}

/** A sample buffer the renderer writes into. */
export type Samples = Float32Array | Float64Array;
