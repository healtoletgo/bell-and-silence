// Validation (spec 7.2): what a bell must be before it is compiled. Reads untrusted input.
import type { Bell } from './types.ts';

export const SCHEMA_VERSION = 1;
export const MAX_MODES = 512;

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
      if (!fin(t60) || t60 <= 0) errors.push(`${at}: T60 must be finite and > 0`);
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
      if (!fin(d) || d <= 0 || !fin(r['gain'])) errors.push('residual duration/gain invalid');
      const filt = r['filter'];
      const env = r['envelope'];
      if (
        !isObj(filt) ||
        !fin(filt['frequencyHz']) ||
        !isObj(env) ||
        !fin(env['attackSeconds']) ||
        !fin(env['decayT60Seconds'])
      )
        errors.push('residual filter/envelope invalid');
    }
  }
  if (!isObj(bell['metadata'])) errors.push('metadata must be an object');
  if (typeof bell['id'] !== 'string' || typeof bell['name'] !== 'string') errors.push('id and name must be strings');
  return errors;
}

export const isBell = (x: unknown): x is Bell => validateBell(x).length === 0;
