// The one conversion between a bell object and a patch (what the bell instrument plays).
// An object keeps force, contact and shape as three properties, each inheriting on its own;
// the engine's mallet is those three together. The object's name is the only name.
import { DEFAULT_SHAPING, type Mallet, type Patch, SHAPING_KEYS, type Shaping } from '../engine/index.ts';
import { get, obj, resolve, restore, same, set } from './model.ts';
import { derivedName, displayName } from './names.ts';
import type { Own, PropKey, Store } from './types.ts';

/** The icon for a bell's family. */
const glyph = (family: string): string =>
  /bowl/i.test(family) ? 'bowl' : /tingsha/i.test(family) ? 'tingsha' : /chime/i.test(family) ? 'chime' : 'bell';

/** The values a bell object keeps for a patch: its bell (unnamed), its shaping and its mallet. */
export function ownOfPatch(p: Patch, name: string): Own {
  const own: Own = {
    name,
    icon: glyph(p.bell.metadata.family ?? ''),
    bell: { ...structuredClone(p.bell), name: '' },
  };
  if (p.bell.metadata.notes) own.notes = p.bell.metadata.notes;
  for (const k of SHAPING_KEYS) {
    const v = p.shaping[k];
    if (v != null) Object.assign(own, { [k]: v });
  }
  if (p.mallet) Object.assign(own, malletOwn(p.mallet));
  return own;
}
const malletOwn = (m: Mallet): Own => ({
  force: m.strengthDb,
  contact: m.contactDurationSeconds,
  shape: m.shapeExponent,
});

/** A bell object as the instrument plays it, named by the object. */
export function patchOf(S: Store, id: string): Patch {
  const b = resolve(S, id, 'bell');
  if (!b) throw new Error(`${displayName(S, id)} has no bell`);
  const bell = { ...structuredClone(b), name: displayName(S, id) };
  const shaping: Record<string, unknown> = {};
  for (const k of SHAPING_KEYS) shaping[k] = resolve(S, id, k) ?? DEFAULT_SHAPING[k];
  const impulse = bell.semantics.kind === 'impulse-response';
  return {
    bell,
    shaping: shaping as Partial<Shaping>,
    mallet: impulse
      ? {
          strengthDb: resolve(S, id, 'force') ?? 0,
          contactDurationSeconds: resolve(S, id, 'contact') ?? 0,
          shapeExponent: resolve(S, id, 'shape') ?? 1,
        }
      : null,
  };
}
/** What an object is based on, as a patch: its prototype's (what Restore returns to). */
export function basePatchOf(S: Store, id: string): Patch {
  const proto = obj(S, id).proto;
  return proto && get(S, proto) && resolve(S, proto, 'bell') ? patchOf(S, proto) : patchOf(S, id);
}

/**
 * Write a patch onto a bell object: each value is set (and set restores what equals the
 * prototype's). A new name is the object's name; the bell itself is kept unnamed.
 */
export function applyPatch(S: Store, id: string, p: Patch): void {
  const cur = patchOf(S, id);
  const unnamed = (b: Patch['bell']) => ({ ...structuredClone(b), name: '' });
  if (!same(unnamed(p.bell), unnamed(cur.bell))) set(S, id, 'bell', unnamed(p.bell));
  const write = <K extends PropKey>(k: K, v: Own[K]): void => {
    if (v === undefined) restore(S, id, k);
    else set(S, id, k, v as NonNullable<Own[K]>);
  };
  for (const k of SHAPING_KEYS) {
    const v = p.shaping[k] ?? DEFAULT_SHAPING[k];
    if (!same(v, cur.shaping[k])) write(k, v);
  }
  if (p.mallet) for (const [k, v] of Object.entries(malletOwn(p.mallet)) as [PropKey, number][]) write(k, v);
  // the name last: the Workshop hands back the name it was shown, which is a rename only if it
  // is neither the derived name nor the prototype's
  const proto = obj(S, id).proto;
  const name = p.bell.name;
  if (name && name !== cur.bell.name) {
    if (name === derivedName(S, id) || (proto && name === displayName(S, proto))) restore(S, id, 'name');
    else set(S, id, 'name', name);
  }
}
