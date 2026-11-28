// The built-in catalog: the six roots and the prototypes people start from. Objects only; no DOM.
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.BellEngine;
  const P = isNode ? require('./presets.js') : root.BellPresets;

  const objs = [];
  const add = (o) => { objs.push(o); return o.id; };
  const proto = (id, protoId, own) => add({ id, proto: protoId, own, catalog: true });
  // children of built-in scores belong to their score; they are built-ins, never catalog entries
  let n = 0;
  const child = (protoId, own = {}) => add({ id: 'c:' + (n++).toString(36), proto: protoId, own });
  const score = (id, name, kids, more = {}) => proto(id, 'score', Object.assign({ name, contents: kids.map((k) => (typeof k === 'string' ? child(k) : child(k[0], k[1]))) }, more));
  const S = (sec) => ({ min: sec, max: sec });

  // ---------- roots: every property a kind has, with its default ----------
  const bellDefaults = { icon: 'bell', bell: null, force: 0, mallet: { contactDurationSeconds: P.DEFAULT_MALLET.contactDurationSeconds, shapeExponent: P.DEFAULT_MALLET.shapeExponent } };
  for (const k of Object.keys(E.DEFAULT_SHAPING)) bellDefaults[k] = E.DEFAULT_SHAPING[k];
  add({ id: 'bell', proto: null, own: bellDefaults });
  add({ id: 'silence', proto: null, own: { icon: 'silence', length: S(60) } });
  add({ id: 'text', proto: null, own: { icon: 'text', texts: [], length: 30 } });
  add({ id: 'image', proto: null, own: { icon: 'image', images: [], length: 60 } });
  add({ id: 'sound', proto: null, own: { icon: 'sound', sounds: [] } });
  add({ id: 'score', proto: null, own: { icon: 'score', contents: [], repeat: null, length: 20 * 60 } });

  // ---------- bells, from the presets ----------
  const glyph = (family) => (/bowl/i.test(family) ? 'bowl' : /tingsha/i.test(family) ? 'tingsha' : /chime/i.test(family) ? 'chime' : 'bell');
  for (const p of P.BUILT_IN) {
    const own = { name: p.bell.name, icon: glyph(p.bell.metadata.family || ''), notes: p.bell.metadata.notes || '', bell: p.bell };
    for (const [k, v] of Object.entries(p.shaping || {})) if (v != null) own[k] = v;
    if (p.mallet) { own.force = p.mallet.strengthDb; own.mallet = { contactDurationSeconds: p.mallet.contactDurationSeconds, shapeExponent: p.mallet.shapeExponent }; }
    else own.mallet = null;
    proto('bell:' + p.bell.id, 'bell', own);
  }

  // ---------- silences ----------
  proto('silence:1', 'silence', { name: 'One minute', length: S(60) });
  proto('silence:5', 'silence', { name: 'Five minutes', length: S(300) });
  proto('silence:2-5', 'silence', { name: 'Two to five minutes', length: { min: 120, max: 300 } });
  proto('silence:fill', 'silence', { name: 'Fill', length: 'fill' });

  // ---------- texts (instructions and reflections are original; quotes are public domain) ----------
  proto('text:instruction', 'text', { name: 'Instruction', length: 20, texts: [
    'Let the breath breathe itself.',
    'Notice where the mind has gone, and gently return.',
    'Soften the face, the jaw, the shoulders.',
    'Feel the weight of the body, resting.',
    'Listen for the farthest sound you can hear.',
    'Rest in the pause between breaths.',
    'Let this moment be enough.',
  ] });
  proto('text:reflection', 'text', { name: 'Reflection', length: 30, texts: [
    'What is here, right now?',
    'What are you holding that you could set down?',
    'Where in the body is there ease?',
    'What would it be like to need nothing from this moment?',
    'What do you notice when you stop trying to notice?',
  ] });
  proto('text:quote', 'text', { name: 'Quote', length: 30, texts: [
    'Be still, and know. — Psalm 46',
    'All shall be well, and all shall be well, and all manner of thing shall be well. — Julian of Norwich',
    'Adopt the pace of nature: her secret is patience. — Ralph Waldo Emerson',
    'The journey of a thousand li commences with a single step. — Lao Tzu',
    'Very little is needed to make a happy life. — Marcus Aurelius',
    'I went to the woods because I wished to live deliberately. — Henry David Thoreau',
  ] });

  // ---------- images: quiet line drawings, drawn here ----------
  const svg = (body) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#f4efe4"/>${body}</svg>`);
  const ink = 'fill="none" stroke="#5d5a4c" stroke-width="2" stroke-linecap="round"';
  proto('image:horizons', 'image', { name: 'Horizons', length: 60, images: [
    svg(`<circle cx="400" cy="300" r="70" fill="#e7c98f"/><rect y="300" width="800" height="200" fill="#f4efe4"/><path d="M60 300H740" ${ink}/>`),
    svg(`<path d="M0 330 L170 200 L260 270 L380 150 L520 290 L610 230 L800 340" ${ink}/><path d="M0 380H800" ${ink} opacity=".4"/>`),
    svg(`<circle cx="560" cy="150" r="38" fill="none" stroke="#5d5a4c" stroke-width="2"/><path d="M80 320H720M200 350H600M300 380H500" ${ink}/>`),
    svg(`<path d="M400 120 a130 130 0 1 0 1 0" fill="none" stroke="#5d5a4c" stroke-width="14" stroke-linecap="round" opacity=".85" transform="rotate(25 400 250)"/>`),
    svg(`<path d="M120 380 C260 360 300 300 400 300 C500 300 540 360 680 380" ${ink}/><path d="M400 300 V180 M400 220 C430 205 450 190 460 170 M400 240 C370 228 352 212 345 195" ${ink}/>`),
  ] });

  // ---------- sound: an empty list to fill with your own files ----------
  proto('sound:yours', 'sound', { name: 'Sound', sounds: [] });

  // ---------- scores ----------
  const four = ['silence', { length: S(4) }];
  // pieces first (practices refer to them), then practices; the catalog lists practices first
  score('score:three-chimes', 'Three chimes', ['bell:breath', four, 'bell:breath', four, 'bell:breath']);
  score('score:reminders', 'Reminders', [['silence', { length: S(240) }], 'bell:breath'], { repeat: 5 });
  score('score:random-reminders', 'Random reminders', ['silence:2-5', ['bell:breath', { force: -12 }]], { repeat: Infinity });
  score('score:sit', 'Sit', ['bell:earth', 'silence:fill', 'bell:earth'], { length: 20 * 60 });
  score('score:morning', 'Morning sit', ['bell:earth', 'silence:5', ['score:reminders', {}], 'silence:fill', 'bell:earth'], { length: 30 * 60 });
  score('score:guided', 'Guided sit', ['bell:presence', 'text:instruction', 'silence:fill', 'text:reflection', 'silence:1', 'score:three-chimes'], { length: 15 * 60 });
  score('score:open-eyes', 'Open eyes', ['bell:stillness', 'image:horizons', 'silence:fill', 'text:quote', 'bell:stillness'], { length: 10 * 60 });
  // order: practices, then pieces
  const order = ['score:sit', 'score:morning', 'score:guided', 'score:open-eyes', 'score:three-chimes', 'score:reminders', 'score:random-reminders'];
  objs.sort((a, b) => (order.indexOf(a.id) + 1 || 0) - (order.indexOf(b.id) + 1 || 0));

  const api = { builtins: objs, glyph };
  if (isNode) module.exports = api; else root.BellCatalog = api;
})(typeof self !== 'undefined' ? self : this);
