// The built-in catalog: the six roots and the prototypes people start from. Objects only; no DOM.
import { MICROPRACTICES } from './micropractices.ts';
import { BUILT_IN } from './presets.ts';
import {
  KIND,
  KINDS,
  type Length,
  type Media,
  type Obj,
  type Own,
  ownOfPatch,
  type Range,
  type Repeat,
} from './score/index.ts';

const objs: Obj[] = [];
const add = (o: Obj): string => {
  objs.push(o);
  return o.id;
};
const proto = (id: string, protoId: string, own: Own): string => add({ id, proto: protoId, own, catalog: true });
/** A built-in no longer offered: kept, unlisted, so scores saved from it still resolve. */
const retire = (id: string): void => {
  const o = objs.find((x) => x.id === id);
  if (o) delete o.catalog;
};
// children of built-in scores belong to their score; they are built-ins, never catalog entries
let n = 0;
const child = (protoId: string, own: Own = {}): string => add({ id: `c:${(n++).toString(36)}`, proto: protoId, own });
type Kid = string | readonly [string, Own];
const score = (
  id: string,
  name: string,
  kids: readonly Kid[],
  more: { repeat?: Repeat; length?: Length } = {},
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
proto('silence:30s', 'silence', { name: 'Half a minute', length: S(30) });
proto('silence:1', 'silence', { name: 'One minute', length: S(60) });
proto('silence:5', 'silence', { name: 'Five minutes', length: S(300) });
proto('silence:10', 'silence', { name: 'Ten minutes', length: S(600) });
proto('silence:2-5', 'silence', { name: 'Two to five minutes', length: { min: 120, max: 300 } });
proto('silence:fill', 'silence', { name: 'Fill', length: 'fill' });

// ---------- texts (instructions and reflections are original; quotes are public domain) ----------
proto('text:settling', 'text', {
  name: 'Settling',
  choices: [
    'Find a way of sitting that is upright and at ease.',
    'Let the eyes close, or rest the gaze softly on the floor.',
    'Feel where the body meets the seat, and let it be held.',
    'Notice the breath, just as it is. There is nothing to change.',
  ],
});
proto('text:metta', 'text', {
  name: 'Kindness',
  choices: [
    'May you be safe. May you be well. May you be at ease.',
    'May I meet this moment with kindness.',
    'May all beings be free from fear.',
  ],
});
proto('text:instruction', 'text', {
  name: 'Returning',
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
  choices: [
    'What is here, right now?',
    'What are you holding that you could set down?',
    'Where in the body is there ease?',
    'What would it be like to need nothing from this moment?',
    'What do you notice when you stop trying to notice?',
  ],
});
proto('text:micropractice', 'text', {
  name: 'Micropractice',
  choices: [...MICROPRACTICES],
});
proto('text:yours', 'text', {
  name: 'Your own text',
  choices: ['Write your own line here.'],
});
proto('text:quote', 'text', {
  name: 'Quote',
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
// breaths: guided patterns, each lasting until the next (the player's breathing; src/physio)
proto('breath:gentle', 'breath', { name: 'Gentle breathing', inhale: 4, holdIn: 0, exhale: 6, holdOut: 0 });
proto('breath:equal', 'breath', { name: 'Equal breathing', inhale: 5, holdIn: 0, exhale: 5, holdOut: 0 });
proto('breath:box', 'breath', { name: 'Box breathing', inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 });
proto('breath:478', 'breath', { name: '4·7·8 breathing', inhale: 4, holdIn: 7, exhale: 8, holdOut: 0 });
proto('breath:none', 'breath', { name: 'No breathing', inhale: 0, holdIn: 0, exhale: 0, holdOut: 0 });

// scenes the player draws: an image's choice names one in its src (scene.ts). Rolling hills is the
// scene before any image; Darkness is a colour
proto('image:hills', 'image', {
  name: 'Rolling hills',
  choices: [{ name: 'Rolling hills', src: 'scene:hills' }],
});
for (const [id, name] of [
  ['ocean', 'Ocean'],
  ['mountains', 'Mountains'],
  ['meadow', 'Meadow'],
  ['space', 'Space'],
  ['earth', 'Earth'],
] as const)
  proto(`image:${id}`, 'image', { name, choices: [{ name, src: `scene:${id}` }] });
proto('image:darkness', 'image', {
  name: 'Darkness',
  choices: [{ name: 'Darkness', src: 'scene:colour:#000000' }],
});
proto('image:horizons', 'image', {
  name: 'Horizons',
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

proto('image:yours', 'image', {
  name: 'Your own image',
  choices: [
    svg(
      'A circle',
      `<circle cx="400" cy="250" r="110" fill="none" stroke="#5d5a4c" stroke-width="2"/><path d="M120 400H680" ${ink} opacity=".4"/>`,
    ),
  ],
});

// ---------- sound: an empty list to fill with your own files ----------
proto('sound:yours', 'sound', { name: 'Sound', choices: [] });

// ---------- scores ----------
// pieces first (practices refer to them), then practices. A child is a prototype id, or one with
// values of its own: a silence with its length, a text with its one line.
const soft = (bell: string, force = -12): Kid => [bell, { force }];
const wait = (sec: number, name?: string): Kid => ['silence', { length: S(sec), ...(name ? { name } : {}) }];
const say = (name: string, line: string): Kid => ['text', { name, choices: [line] }];

// three bells to open, each given room to ring
score('score:three-chimes', 'Opening bells', ['bell:earth', wait(6), 'bell:earth', wait(6), 'bell:earth'], {
  length: 'fill',
});
score(
  'score:settling',
  'Settling in',
  [
    say('Posture', 'Find a way of sitting that is upright and at ease.'),
    wait(30),
    say('Eyes', 'Let the eyes close, or rest the gaze softly on the floor.'),
    wait(25),
    say('Breath', 'Notice the breath, just as it is. There is nothing to change.'),
    wait(40),
  ],
  { length: 'fill' },
);
score(
  'score:slow-breaths',
  'Slow breaths',
  [say('In', 'Breathe in… two, three, four.'), wait(4), say('Out', 'And out… two, three, four, five, six.'), wait(6)],
  { length: 'fill' },
);
score(
  'score:random-bell',
  'A bell, sometime',
  [['silence', { length: { min: 15 * 60, max: 45 * 60 } }], soft('bell:breath')],
  { length: 'fill' },
);
score(
  'score:focus-round',
  'Focus and rest',
  ['bell:awakening', wait(25 * 60, 'Focus'), soft('bell:breath'), wait(5 * 60, 'Rest')],
  { length: 'fill' },
);

score(
  'score:micropractice-minute',
  'A micropractice a minute',
  [soft('bell:breath'), 'text:micropractice', 'silence:1'],
  {
    length: 'fill',
  },
);

score('score:sit', 'Sit', ['score:three-chimes', 'silence:fill', 'bell:earth'], { length: S(20 * 60) });
score('score:breathe', 'Breathe', [soft('bell:breath'), 'breath:gentle', 'silence:fill', 'bell:breath'], {
  length: S(10 * 60),
});
score('score:reset', 'Short reset', [soft('bell:breath'), 'silence:fill', 'bell:breath'], { length: S(5 * 60) });
score(
  'score:morning',
  'Sit with a halfway bell',
  ['score:three-chimes', 'silence:fill', soft('bell:breath'), 'silence:fill', 'bell:earth'],
  {
    length: S(30 * 60),
  },
);
score(
  'score:body-scan',
  'Body scan',
  [
    soft('bell:presence'),
    'score:settling',
    say(
      'Head and face',
      'Bring attention to the top of the head, then the face. Let the forehead, eyes and jaw soften.',
    ),
    wait(90),
    say('Neck and shoulders', 'Move to the neck and shoulders. Notice any holding, and let it be there, or let it go.'),
    wait(90),
    say('Arms and hands', 'Feel down through the arms to the hands. Sense the fingers, and the air on the skin.'),
    wait(90),
    say('Chest', 'Rest in the chest. Feel it rise and fall with each breath.'),
    wait(90),
    say('Belly', 'Let the belly be soft. Notice the breath moving here too.'),
    wait(90),
    say('Back', 'Sense the whole back, from the shoulders to the base of the spine.'),
    wait(90),
    say('Hips and legs', 'Move through the hips and down the legs, slowly, noticing whatever is there.'),
    wait(90),
    say('Feet', 'Arrive at the feet: the heels, the soles, the toes, the contact with the floor.'),
    wait(90),
    say('Whole body', 'Now hold the whole body in awareness at once, breathing.'),
    'silence:fill',
    'bell:presence',
  ],
  { length: S(20 * 60) },
);
score(
  'score:metta',
  'Loving-kindness',
  [
    soft('bell:sanctuary'),
    'score:settling',
    say('Yourself', 'Begin with yourself. May I be safe. May I be well. May I be at ease.'),
    wait(150),
    say('Someone you love', 'Bring to mind someone you love. May you be safe. May you be well. May you be at ease.'),
    wait(150),
    say('Someone neutral', 'Someone you barely know: a neighbour, a stranger. May you be safe, and well, and at ease.'),
    wait(150),
    say(
      'Someone difficult',
      'Someone you find difficult, as far as feels right today. May you, too, be safe and well.',
    ),
    wait(150),
    say('All beings', 'Let it widen to everyone, everywhere. May all beings be safe. May all beings be at ease.'),
    'silence:fill',
    'bell:sanctuary',
  ],
  { length: S(15 * 60) },
);
score(
  'score:mindful-bell',
  'Mindfulness bell',
  // as many randomly spaced bells as fit, and quiet for whatever is left
  [['score:random-bell', { repeat: 'all' }], 'silence:fill'],
  { length: S(2 * 60 * 60) },
);
score('score:work-rest', 'Work and rest', [['score:focus-round', { repeat: 4 }], 'bell:awakening'], {
  length: S(4 * 30 * 60),
});
score(
  'score:wind-down',
  'Wind-down',
  [
    soft('bell:moonwater', -18),
    say('Arrive', 'Lie down, or sit back. Let the day be over for now.'),
    wait(30),
    say('Slow breathing', 'Breathe in gently for a count of four, and out for a count of six.'),
    wait(20),
    ['score:slow-breaths', { repeat: 12 }],
    say('Let go', 'Now let the breath find its own pace. Nothing more to do.'),
    wait(20),
    'silence:fill',
    soft('bell:moonwater', -18),
  ],
  { length: S(15 * 60) },
);
score(
  'score:open-eyes',
  'Gazing',
  [
    'bell:stillness',
    say('Gaze', 'Rest your eyes on the picture. When the mind wanders, come back to it.'),
    wait(20),
    'image:horizons',
    'silence:fill',
    'bell:stillness',
  ],
  { length: S(10 * 60) },
);

score(
  'score:micropractices',
  'Sit with micropractices',
  // no opening bell: the first minute's soft bell begins it
  [['score:micropractice-minute', { repeat: 'all' }], 'silence:fill', 'bell:earth'],
  { length: S(12 * 60) },
);

// where a new practice and a new piece start, not listed (Home's New rows open them): a practice
// as a bell, a silence that fills, a bell; a piece empty
score('score:new-practice', 'My practice', ['bell:earth', 'silence:fill', 'bell:earth'], { length: S(20 * 60) });
score('score:new-piece', 'My piece', [], { length: 'fill' });
retire('score:new-practice');
retire('score:new-piece');

// earlier practices, kept so scores saved from them still open
score('score:reminders', 'Reminders', [['silence', { length: S(240) }], 'bell:breath'], { repeat: 5 });
score('score:random-reminders', 'Random reminders', ['silence:2-5', ['bell:breath', { force: -12 }]], {
  repeat: 'all',
});
score(
  'score:guided',
  'Guided sit',
  ['bell:presence', 'text:instruction', 'silence:fill', 'text:reflection', 'silence:1', 'score:three-chimes'],
  { length: S(15 * 60) },
);
for (const id of ['score:reminders', 'score:random-reminders', 'score:guided']) retire(id);

// a line of notes on each, said in the catalog under its name
const NOTES: Readonly<Record<string, string>> = {
  'silence:30s': 'A short pause.',
  'silence:1': 'A minute of quiet.',
  'silence:5': 'Five minutes of quiet.',
  'silence:10': 'Ten minutes of quiet.',
  'silence:2-5': 'Quiet for a length chosen by chance each time.',
  'silence:fill': 'Takes whatever time is left.',
  'text:settling': 'A line to help the body settle.',
  'text:metta': 'A wish of kindness.',
  'text:instruction': 'A reminder to come back to the breath.',
  'text:reflection': 'A question to rest with.',
  'text:micropractice': 'A small invitation to notice what is here.',
  'text:yours': 'One line to start from: change it to your own.',
  'image:hills': 'The sky, the hills and the sun crossing them: the scene before any other.',
  'image:darkness': 'Black, and nothing else.',
  'breath:gentle': 'In for four, out for six: a long, easy exhale.',
  'breath:equal': 'In for five, out for five.',
  'breath:box': 'In, hold, out, hold: four seconds each.',
  'breath:478': 'In for four, hold for seven, out for eight.',
  'breath:none': 'The guided breathing stops; the scene rests.',
  'image:ocean': 'Open water under the day: the sun and the stars on it, rising with the breath.',
  'image:mountains': 'Peaks in layers, mist in the valleys gathering with the breath.',
  'image:meadow': 'Grass under a wide sky, bending in a wind that breathes.',
  'image:space': 'Deep sky and slow light, a nebula that opens with the breath.',
  'image:earth': 'The planet from far off, its air glowing with the breath.',
  'image:yours': 'A plain picture to start from: add your own.',
  'text:quote': 'A few words from an old voice.',
  'image:horizons': 'Hills under a wide sky, to rest the eyes on.',
  'sound:yours': 'A recording of your own.',
  'score:three-chimes': 'Three bells, six seconds apart, to begin.',
  'score:settling': 'Posture, eyes, breath: spoken, with pauses.',
  'score:slow-breaths': 'One slow breath: in for four, out for six.',
  'score:random-bell': 'Quiet, then a soft bell at an unknown moment.',
  'score:focus-round': 'Twenty-five minutes of focus, five of rest.',
  'score:micropractice-minute': 'A soft bell, and a micropractice to rest with for a minute.',
  'score:micropractices': 'A soft bell each minute, and something small to notice.',
  'score:sit': 'Opening bells, quiet, and a bell to end.',
  'score:breathe': 'A guided breath, in for four and out for six; the scene breathes with you.',
  'score:reset': 'A few minutes to stop and breathe.',
  'score:morning': 'A soft bell marks the middle of the sit.',
  'score:body-scan': 'Attention moves through the body, head to feet.',
  'score:metta': 'Wishes of kindness, widening from yourself to everyone.',
  'score:mindful-bell': 'A soft bell now and then, to come back to the moment.',
  'score:work-rest': 'Rounds of focus and rest through a working stretch.',
  'score:wind-down': 'Slow breathing to let the day go, before sleep.',
  'score:open-eyes': 'Meditate with open eyes, resting the gaze on a picture.',
};
for (const [id, notes] of Object.entries(NOTES)) {
  const o = objs.find((x) => x.id === id);
  if (!o) throw new Error(`notes for ${id}, which is not built in`);
  o.own.notes = notes;
}

// the catalog lists practices first, then pieces
const order = [
  'score:sit',
  'score:breathe',
  'score:reset',
  'score:morning',
  'score:body-scan',
  'score:metta',
  'score:mindful-bell',
  'score:work-rest',
  'score:wind-down',
  'score:open-eyes',
  'score:micropractices',
  'score:three-chimes',
  'score:settling',
  'score:focus-round',
  'score:slow-breaths',
  'score:random-bell',
  'score:micropractice-minute',
];
const rank = (id: string): number => order.indexOf(id) + 1;
objs.sort((a, b) => rank(a.id) - rank(b.id));

export const builtins: readonly Obj[] = objs;
