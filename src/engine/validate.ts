// Validation (spec 7.2): what a bell must be before it is compiled. Reads untrusted input.
import { clamp01 } from './math.ts';
import { SHAPING_KEYS } from './measure.ts';
import { ROOMS } from './room.ts';
import type { Bell, RoomName, Shaping, ShapingKey } from './types.ts';

export const SCHEMA_VERSION = 1;
export const MAX_MODES = 512;
/** A mode's T60 in seconds: below this it is a click, above it the pole is indistinguishable from 1. */
export const T60_RANGE = { min: 1e-3, max: 1e5 } as const;
/** The longest residual noise, in seconds. */
export const MAX_RESIDUAL_SECONDS = 30;
/** The longest mallet contact, in seconds (the padded mallet is 0.016). */
export const MAX_CONTACT_SECONDS = 0.1;

type Loose = Record<string, unknown>;
const isObj = (x: unknown): x is Loose => typeof x === 'object' && x !== null;
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Every reason the value is not a bell this engine can play; empty when it is one. */
export function validateBell(bell: unknown): string[] {
  if (!isObj(bell)) return ['bell is not an object'];
  const errors: string[] = [];
  if (bell['schemaVersion'] !== SCHEMA_VERSION)
    errors.push(`unsupported schemaVersion ${String(bell['schemaVersion'])}`);
  const sem = bell['semantics'];
  if (!isObj(sem) || (sem['kind'] !== 'impulse-response' && sem['kind'] !== 'strike-response'))
    errors.push('semantics.kind must be impulse-response or strike-response');
  const channels = bell['channelCount'];
  if (channels !== 1 && channels !== 2) errors.push('channelCount must be 1 or 2');
  const modes = bell['modes'];
  if (!Array.isArray(modes)) errors.push('modes must be an array');
  else {
    if (modes.length === 0) errors.push('a bell needs at least one mode');
    if (modes.length > MAX_MODES) errors.push(`too many modes (${modes.length} > ${MAX_MODES})`);
    const ids = new Set<string>();
    modes.forEach((m: unknown, i) => {
      if (!isObj(m)) {
        errors.push(`mode ${i}: not an object`);
        return;
      }
      const id = m['id'];
      const at = `mode ${typeof id === 'string' && id ? id : i}`;
      if (typeof id !== 'string') errors.push(`${at}: id must be a string`);
      else if (ids.has(id)) errors.push(`${at}: duplicate id`);
      else ids.add(id);
      const f = m['frequencyHz'];
      if (!fin(f) || f <= 0) errors.push(`${at}: frequency must be finite and > 0`);
      const t60 = m['decayT60Seconds'];
      if (!fin(t60) || t60 < T60_RANGE.min || t60 > T60_RANGE.max)
        errors.push(`${at}: T60 must be between ${T60_RANGE.min} and ${T60_RANGE.max} s`);
      const cs = m['channelCoefficients'];
      if (!Array.isArray(cs) || cs.length !== channels)
        errors.push(`${at}: needs ${String(channels)} channel coefficients`);
      else
        for (const c of cs as unknown[]) {
          if (!isObj(c) || !fin(c['re']) || !fin(c['im'])) errors.push(`${at}: coefficient not finite`);
        }
      if (m['trajectory']) errors.push(`${at}: trajectories are not supported in this version`);
    });
  }
  const r = bell['residual'];
  if (r) {
    if (!isObj(r) || r['kind'] !== 'filtered-noise')
      errors.push(`unsupported residual kind ${isObj(r) ? String(r['kind']) : ''}`);
    else {
      const d = r['durationSeconds'];
      if (!fin(d) || d <= 0 || d > MAX_RESIDUAL_SECONDS || !fin(r['gain']))
        errors.push(`residual duration must be in (0, ${MAX_RESIDUAL_SECONDS}] s and its gain finite`);
      const filt = r['filter'];
      const env = r['envelope'];
      const q = isObj(filt) ? filt['q'] : undefined;
      if (
        !isObj(filt) ||
        !fin(filt['frequencyHz']) ||
        filt['frequencyHz'] <= 0 ||
        (q !== undefined && (!fin(q) || q <= 0))
      )
        errors.push('residual filter needs a frequency > 0 and, if given, a q > 0');
      if (
        !isObj(env) ||
        !fin(env['attackSeconds']) ||
        env['attackSeconds'] < 0 ||
        !fin(env['decayT60Seconds']) ||
        env['decayT60Seconds'] <= 0
      )
        errors.push('residual envelope needs an attack >= 0 and a T60 > 0');
    }
  }
  if (!isObj(bell['metadata'])) errors.push('metadata must be an object');
  if (typeof bell['id'] !== 'string' || typeof bell['name'] !== 'string') errors.push('id and name must be strings');
  return errors;
}

export const isBell = (x: unknown): x is Bell => validateBell(x).length === 0;

/** What a mallet's values can be: the one table of its bounds (the score's property table reads it too). */
export const MALLET_BOUNDS = {
  force: { min: -60, max: 24 },
  contact: { min: 0, max: MAX_CONTACT_SECONDS },
  shape: { min: 0.25, max: 8 },
} as const;
/** Every reason the value is not a mallet this engine can strike with; empty when it is one. */
export function validateMallet(m: unknown): string[] {
  if (!isObj(m)) return ['mallet is not an object'];
  const errors: string[] = [];
  const db = m['strengthDb'];
  if (!fin(db) || db < MALLET_BOUNDS.force.min || db > MALLET_BOUNDS.force.max)
    errors.push('mallet strength must be between -60 and 24 dB');
  const c = m['contactDurationSeconds'];
  if (!fin(c) || c < 0 || c > MAX_CONTACT_SECONDS)
    errors.push(`mallet contact must be in [0, ${MAX_CONTACT_SECONDS}] s (0 is a unit impulse)`);
  const e = m['shapeExponent'];
  if (!fin(e) || e < MALLET_BOUNDS.shape.min || e > MALLET_BOUNDS.shape.max)
    errors.push('mallet shape exponent must be between 0.25 and 8');
  return errors;
}

/** Values a characteristic can take: a room by name, a room amount from 0 to 1, Hz and seconds above 0. */
export const POSITIVE_SHAPING: readonly ShapingKey[] = ['pitch', 'ring', 'highsRing', 'shimmer'];
/** Only the characteristic keys survive, with values they can have; anything else is dropped. */
export function cleanShaping(sh: unknown): Partial<Shaping> {
  if (typeof sh !== 'object' || sh === null) return {};
  const src = sh as Record<string, unknown>;
  const out: Partial<Shaping> = {};
  for (const k of SHAPING_KEYS) {
    const v = src[k];
    if (k === 'room') {
      if (v === 'dry' || (typeof v === 'string' && Object.hasOwn(ROOMS, v))) out.room = v as RoomName;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      if (k === 'roomAmount') out.roomAmount = clamp01(v);
      else if (!POSITIVE_SHAPING.includes(k) || v > 0) out[k] = v;
    }
  }
  return out;
}
