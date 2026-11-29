// The built-in catalog: the six roots and the prototypes people start from. Objects only; no DOM.
import { BUILT_IN } from './presets.ts';
import { KIND, KINDS, type Media, type Obj, type Own, ownOfPatch, type Range, type Repeat } from './score/index.ts';

const objs: Obj[] = [];
const add = (o: Obj): string => {
  objs.push(o);
  return o.id;
};
const proto = (id: string, protoId: string, own: Own): string => add({ id, proto: protoId, own, catalog: true });
// children of built-in scores belong to their score; they are built-ins, never catalog entries
let n = 0;
const child = (protoId: string, own: Own = {}): string => add({ id: `c:${(n++).toString(36)}`, proto: protoId, own });
type Kid = string | readonly [string, Own];
const score = (
  id: string,
  name: string,
  kids: readonly Kid[],
  more: { repeat?: Repeat; length?: Range } = {},
): string =>
  proto(id, 'score', {
    name,
    contents: kids.map((k) => (typeof k === 'string' ? child(k) : child(k[0], k[1]))),
    ...more,
  });
const S = (sec: number): Range => ({ min: sec, max: sec });

// ---------- roots: one per kind, from the kind table ----------
for (const k of KINDS) add({ id: k, proto: null, own: structuredClone(KIND[k].defaults) });

// ---------- bells, from the presets ----------
for (const p of BUILT_IN) proto(`bell:${p.bell.id}`, 'bell', ownOfPatch(p, p.bell.name));

// ---------- silences ----------
proto('silence:1', 'silence', { name: 'One minute', length: S(60) });
proto('silence:5', 'silence', { name: 'Five minutes', length: S(300) });
proto('silence:2-5', 'silence', { name: 'Two to five minutes', length: { min: 120, max: 300 } });
proto('silence:fill', 'silence', { name: 'Fill', length: 'fill' });

// ---------- texts (instructions and reflections are original; quotes are public domain) ----------
proto('text:instruction', 'text', {
  name: 'Instruction',
  length: S(20),
  choices: [
    'Let the breath breathe itself.',
    'Notice where the mind has gone, and gently return.',
    'Soften the face, the jaw, the shoulders.',
    'Feel the weight of the body, resting.',
    'Listen for the farthest sound you can hear.',
    'Rest in the pause between breaths.',
    'Let this moment be enough.',
  ],
});
proto('text:reflection', 'text', {
  name: 'Reflection',
  length: S(30),
  choices: [
    'What is here, right now?',
    'What are you holding that you could set down?',
    'Where in the body is there ease?',
    'What would it be like to need nothing from this moment?',
    'What do you notice when you stop trying to notice?',
  ],
});
proto('text:quote', 'text', {
  name: 'Quote',
  length: S(30),
  choices: [
    'Be still, and know. — Psalm 46',
    'All shall be well, and all shall be well, and all manner of thing shall be well. — Julian of Norwich',
    'Adopt the pace of nature: her secret is patience. — Ralph Waldo Emerson',
    'The journey of a thousand li commences with a single step. — Lao Tzu',
    'Very little is needed to make a happy life. — Marcus Aurelius',
    'I went to the woods because I wished to live deliberately. — Henry David Thoreau',
  ],
});

// ---------- images: quiet line drawings, drawn here ----------
const svg = (name: string, body: string): Media => ({
  name,
  src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#f4efe4"/>${body}</svg>`)}`,
});
const ink = 'fill="none" stroke="#5d5a4c" stroke-width="2" stroke-linecap="round"';
proto('image:horizons', 'image', {
  name: 'Horizons',
  length: S(60),
  choices: [
    svg(
      'Sunset',
      `<circle cx="400" cy="300" r="70" fill="#e7c98f"/><rect y="300" width="800" height="200" fill="#f4efe4"/><path d="M60 300H740" ${ink}/>`,
    ),
    svg(
      'Mountains',
      `<path d="M0 330 L170 200 L260 270 L380 150 L520 290 L610 230 L800 340" ${ink}/><path d="M0 380H800" ${ink} opacity=".4"/>`,
    ),
    svg(
      'Moon',
      `<circle cx="560" cy="150" r="38" fill="none" stroke="#5d5a4c" stroke-width="2"/><path d="M80 320H720M200 350H600M300 380H500" ${ink}/>`,
    ),
    svg(
      'Ensō',
      `<path d="M400 120 a130 130 0 1 0 1 0" fill="none" stroke="#5d5a4c" stroke-width="14" stroke-linecap="round" opacity=".85" transform="rotate(25 400 250)"/>`,
    ),
    svg(
      'Sprout',
      `<path d="M120 380 C260 360 300 300 400 300 C500 300 540 360 680 380" ${ink}/><path d="M400 300 V180 M400 220 C430 205 450 190 460 170 M400 240 C370 228 352 212 345 195" ${ink}/>`,
    ),
  ],
});

// ---------- sound: an empty list to fill with your own files ----------
proto('sound:yours', 'sound', { name: 'Sound', choices: [] });

// ---------- scores ----------
const four: Kid = ['silence', { length: S(4) }];
// pieces first (practices refer to them), then practices
score('score:three-chimes', 'Three chimes', ['bell:breath', four, 'bell:breath', four, 'bell:breath']);
score('score:reminders', 'Reminders', [['silence', { length: S(240) }], 'bell:breath'], { repeat: 5 });
score('score:random-reminders', 'Random reminders', ['silence:2-5', ['bell:breath', { force: -12 }]], {
  repeat: 'all',
});
score('score:sit', 'Sit', ['bell:earth', 'silence:fill', 'bell:earth'], { length: S(20 * 60) });
score(
  'score:morning',
  'Morning sit',
  ['bell:earth', 'silence:5', ['score:reminders', {}], 'silence:fill', 'bell:earth'],
  { length: S(30 * 60) },
);
score(
  'score:guided',
  'Guided sit',
  ['bell:presence', 'text:instruction', 'silence:fill', 'text:reflection', 'silence:1', 'score:three-chimes'],
  { length: S(15 * 60) },
);
score(
  'score:open-eyes',
  'Open eyes',
  ['bell:stillness', 'image:horizons', 'silence:fill', 'text:quote', 'bell:stillness'],
  { length: S(10 * 60) },
);
// the catalog lists practices first, then pieces
const order = [
  'score:sit',
  'score:morning',
  'score:guided',
  'score:open-eyes',
  'score:three-chimes',
  'score:reminders',
  'score:random-reminders',
];
const rank = (id: string): number => order.indexOf(id) + 1;
objs.sort((a, b) => rank(a.id) - rank(b.id));

export const builtins: readonly Obj[] = objs;
