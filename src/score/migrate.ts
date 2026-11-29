// Saved objects from earlier versions, read as this one: done once, when they are loaded.
type Loose = Record<string, unknown>;
const isObj = (x: unknown): x is Loose => typeof x === 'object' && x !== null;
/** Version 1 to 2: lengths are ranges, the three lists are choices, the mallet is two values, the name is the object's. */
export function migrateOwn(own: Loose): Loose {
  const out: Loose = { ...own };
  if (typeof out['length'] === 'number') out['length'] = { min: out['length'], max: out['length'] };
  const media = (x: unknown): unknown =>
    typeof x === 'string'
      ? { name: '', src: x }
      : isObj(x) && typeof x['asset'] === 'string'
        ? {
            name: x['name'] ?? '',
            src: `asset:${x['asset']}`,
            ...(typeof x['length'] === 'number' ? { length: x['length'] } : {}),
          }
        : x;
  for (const key of ['texts', 'images', 'sounds']) {
    const list = out[key];
    delete out[key];
    if (Array.isArray(list)) out['choices'] = key === 'texts' ? list : list.map(media);
  }
  const m = out['mallet'];
  delete out['mallet'];
  if (isObj(m)) {
    out['contact'] = m['contactDurationSeconds'];
    out['shape'] = m['shapeExponent'];
  }
  const bell = out['bell'];
  if (isObj(bell)) {
    if (typeof out['name'] !== 'string' && typeof bell['name'] === 'string' && bell['name']) out['name'] = bell['name'];
    out['bell'] = { ...bell, name: '' };
  }
  return out;
}
