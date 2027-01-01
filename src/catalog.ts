// The built-in catalog: the roots (one per kind) and the prototypes people start from. Objects only; no DOM.
import { MICROPRACTICES } from './micropractices.ts';
import { PASSAGES } from './passages.ts';
import { BUILT_IN } from './presets.ts';
import { QUOTES } from './quotes.ts';
import {
  type Duration,
  KIND,
  KINDS,
  type Media,
  type Obj,
  type Own,
  ownOfPatch,
  type Range,
  type Repeat,
} from './score/index.ts';
import { linesOf } from './sources.ts';
import { THERE, TURNING_WORDS } from './turning-words.ts';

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
  more: { repeat?: Repeat; duration?: Duration } = {},
): string =>
  proto(id, 'score', {
    name,
    contents: kids.map((k) => (typeof k === 'string' ? child(k) : child(k[0], k[1]))),
    ...more,
  });
const S = (sec: number): Range => ({ min: sec, max: sec });
// the library's lengths: a quick practice and a normal one; only a long one (an hour or more) is another
const QUICK = S(5 * 60);
const NORMAL = S(12 * 60);

// ---------- roots: one per kind, from the kind table ----------
for (const k of KINDS) add({ id: k, proto: null, own: structuredClone(KIND[k].defaults) });

// ---------- bells, from the presets ----------
for (const p of BUILT_IN) proto(`bell:${p.bell.id}`, 'bell', ownOfPatch(p, p.bell.name));

// ---------- silences ----------
proto('silence:30s', 'silence', { name: 'Half a minute', duration: S(30) });
proto('silence:1', 'silence', { name: 'One minute', duration: S(60) });
proto('silence:5', 'silence', { name: 'Five minutes', duration: S(300) });
proto('silence:10', 'silence', { name: 'Ten minutes', duration: S(600) });
proto('silence:2-5', 'silence', { name: 'Two to five minutes', duration: { min: 120, max: 300 } });
proto('silence:fill', 'silence', { name: 'Fill', duration: 'fill' });

// ---------- texts (what others wrote is in passages.ts and quotes.ts) ----------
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
proto('text:turning-word', 'text', {
  name: 'Turning word',
  choices: [...TURNING_WORDS],
});
proto('text:passage', 'text', {
  name: 'Buddhist passage',
  choices: linesOf(PASSAGES),
});
proto('text:yours', 'text', {
  name: 'Your own text',
  choices: ['Write your own line here.'],
});
proto('text:quote', 'text', {
  name: 'Quote',
  choices: linesOf(QUOTES),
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
// hearts: simulated heartbeats, each heard until the next (src/physio); the same body as the breath
proto('heart:resting', 'heart', { name: 'Resting heart', rate: 62, variability: 35, coherence: 0.4 });
proto('heart:calm', 'heart', { name: 'Calm heart', rate: 56, variability: 60, coherence: 0.9 });
proto('heart:none', 'heart', { name: 'No heartbeat', rate: 0 });

// scenes the player draws: an image's choice names one in its src (scene.ts). Darkness, a colour,
// is the scene before any image; each library practice opens on its own, so every scene is met
proto('image:hills', 'image', {
  name: 'Rolling hills',
  choices: [{ name: 'Rolling hills', src: 'scene:hills' }],
});
for (const [id, name] of [
  ['ocean', 'Ocean'],
  ['mountains', 'Mountains'],
  ['space', 'Space'],
  ['earth', 'Earth'],
] as const)
  proto(`image:${id}`, 'image', { name, choices: [{ name, src: `scene:${id}` }] });
proto('image:darkness', 'image', {
  name: 'Darkness',
  choices: [{ name: 'Darkness', src: 'scene:colour:#000000' }],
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
const wait = (sec: number, name?: string): Kid => ['silence', { duration: S(sec), ...(name ? { name } : {}) }];
const say = (name: string, line: string): Kid => ['text', { name, choices: [line] }];
/** A text with nothing in it: the words before it fade, and nothing takes their place (it is named Blank). */
const blank: Kid = ['text', {}];

// three bells to open, each given room to ring
score('score:three-chimes', 'Opening bells', ['bell:earth', wait(6), 'bell:earth', wait(6), 'bell:earth'], {
  duration: 'fill',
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
  { duration: 'fill' },
);
score(
  'score:slow-breaths',
  'Slow breaths',
  [say('In', 'Breathe in… two, three, four.'), wait(4), say('Out', 'And out… two, three, four, five, six.'), wait(6)],
  { duration: 'fill' },
);
score(
  'score:random-bell',
  'A bell, sometime',
  [['silence', { duration: { min: 10 * 60, max: 20 * 60 } }], soft('bell:breath')],
  { duration: 'fill' },
);
score(
  'score:focus-round',
  'Focus and rest',
  ['bell:awakening', wait(25 * 60, 'Focus'), soft('bell:breath'), wait(5 * 60, 'Rest')],
  { duration: 'fill' },
);

score('score:passage-minute', 'A passage a minute', [soft('bell:breath'), 'text:passage', 'silence:1'], {
  duration: 'fill',
});
score(
  'score:micropractice-minute',
  'A micropractice a minute',
  [soft('bell:breath'), 'text:micropractice', 'silence:1'],
  {
    duration: 'fill',
  },
);

score('score:sit', 'Sit', ['image:hills', 'score:three-chimes', 'silence:fill', 'bell:earth'], {
  duration: NORMAL,
});
score(
  'score:breathe',
  'Breathe',
  ['image:ocean', soft('bell:breath'), 'breath:gentle', 'heart:calm', 'silence:fill', 'bell:breath'],
  {
    duration: QUICK,
  },
);
score('score:reset', 'Short reset', ['image:mountains', soft('bell:breath'), 'silence:fill', 'bell:breath'], {
  duration: S(5 * 60),
});
score(
  'score:morning',
  'Sit with a halfway bell',
  ['image:space', 'score:three-chimes', 'silence:fill', soft('bell:breath'), 'silence:fill', 'bell:earth'],
  {
    duration: S(30 * 60),
  },
);
score(
  'score:body-scan',
  'Body scan',
  [
    'image:hills',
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
  { duration: S(20 * 60) },
);
score(
  'score:metta',
  'Loving-kindness',
  [
    'image:earth',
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
  { duration: S(15 * 60) },
);
score(
  'score:mindful-bell',
  'Mindfulness bell',
  // as many randomly spaced bells as fit, and quiet for whatever is left
  ['image:ocean', ['score:random-bell', { repeat: 'fill' }], 'silence:fill'],
  { duration: S(2 * 60 * 60) },
);
score('score:work-rest', 'Work and rest', ['image:darkness', ['score:focus-round', { repeat: 4 }], 'bell:awakening'], {
  duration: S(4 * 30 * 60),
});
score(
  'score:wind-down',
  'Wind-down',
  [
    'image:space',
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
  { duration: S(15 * 60) },
);
score(
  'score:open-eyes',
  'Gazing',
  [
    // the picture from the first moment; the words for a while, then only the picture
    'image:mountains',
    'bell:stillness',
    say('Gaze', 'Rest your eyes on the picture. When the mind wanders, come back to it.'),
    wait(10),
    blank,
    'silence:fill',
    'bell:stillness',
  ],
  { duration: S(10 * 60) },
);

score(
  'score:passages',
  'Buddhist passages',
  // as the micropractices: a soft bell each minute, and a line to sit with
  ['image:mountains', ['score:passage-minute', { repeat: 'fill' }], 'silence:fill', 'bell:earth'],
  { duration: NORMAL },
);
score(
  'score:micropractices',
  'Micropractices',
  // no opening bell: the first minute's soft bell begins it
  ['image:hills', ['score:micropractice-minute', { repeat: 'fill' }], 'silence:fill', 'bell:earth'],
  { duration: NORMAL },
);

// where a new practice and a new piece start, not listed (Home's New rows open them): a practice
// as a bell, a silence that fills, a bell; a piece empty
score('score:new-practice', 'My practice', ['bell:earth', 'silence:fill', 'bell:earth'], { duration: NORMAL });
score('score:new-piece', 'My piece', [], { duration: 'fill' });
retire('score:new-practice');
retire('score:new-piece');

// earlier practices, kept so scores saved from them still open
score('score:reminders', 'Reminders', [['silence', { duration: S(240) }], 'bell:breath'], { repeat: 5 });
score('score:random-reminders', 'Random reminders', ['silence:2-5', ['bell:breath', { force: -12 }]], {
  repeat: 'fill',
});
score(
  'score:guided',
  'Guided sit',
  ['bell:presence', 'text:instruction', 'silence:fill', 'text:reflection', 'silence:1', 'score:three-chimes'],
  { duration: S(15 * 60) },
);
for (const id of ['score:reminders', 'score:random-reminders', 'score:guided']) retire(id);

// after the rest, so that no earlier child's id moves (they are counted in order)
score('score:turning-word-minute', 'A turning word a minute', [soft('bell:breath'), 'text:turning-word', 'silence:1'], {
  duration: 'fill',
});
score(
  'score:there',
  'There',
  // the lines in order; the last is given longer
  THERE.flatMap((line, i) => [say(line, line), wait(i < THERE.length - 1 ? 12 : 30)]),
  { duration: 'fill' },
);
score(
  'score:turning-words',
  'Turning words',
  // as the passages: a soft bell each minute, and a line to look into
  ['image:space', ['score:turning-word-minute', { repeat: 'fill' }], 'silence:fill', 'score:there', 'bell:earth'],
  { duration: NORMAL },
);
// it ended with There until 2026-12-30; that child is made still, so that no later child's id moves
{
  const own = objs.find((o) => o.id === 'score:turning-words')?.own;
  if (!own?.contents) throw new Error('Turning words is not built in');
  own.contents = own.contents.filter((c) => objs.find((o) => o.id === c)?.proto !== 'score:there');
}

score(
  'score:loving-kindness',
  'Loving-kindness',
  // a bell brings each new line, so the eyes can rest between them; the wishes share the time evenly
  [
    'image:earth',
    soft('bell:sanctuary'),
    say('Settle', 'Sit at ease. Each bell brings a new wish: read it, then repeat it quietly to yourself.'),
    wait(20),
    ...(
      [
        ['Yourself', 'Begin with yourself. May I be safe. May I be well. May I be at ease.'],
        ['Someone you love', 'Bring to mind someone you love. May you be safe. May you be well. May you be at ease.'],
        [
          'Someone neutral',
          'Someone you barely know: a neighbour, a stranger. May you be safe, and well, and at ease.',
        ],
        [
          'Someone difficult',
          'Someone you find difficult, as far as feels right today. May you, too, be safe and well.',
        ],
        ['All beings', 'Let it widen to everyone, everywhere. May all beings be safe. May all beings be at ease.'],
      ] as const
    ).flatMap(([name, line]): Kid[] => [soft('bell:sanctuary'), say(name, line), 'silence:fill']),
    'bell:sanctuary',
  ],
  { duration: NORMAL },
);

// left out of the library (2026-12-30): Sit at another length or with one thing more, a work timer, and guidance
// that only the eyes could follow (score:metta is the Loving-kindness before the one above)
for (const id of [
  'score:reset',
  'score:morning',
  'score:body-scan',
  'score:metta',
  'score:work-rest',
  'score:wind-down',
  'score:open-eyes',
])
  retire(id);

/** Notes of several lines: the first is the list's, all of them the practice page's. */
const lines = (...l: string[]): string => l.join('\n');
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
  'text:turning-word': 'A question that turns attention around.',
  'text:passage': 'A line from the sutras or a teacher, with where it is from.',
  'text:yours': 'One line to start from: change it to your own.',
  'image:hills': 'The sky, the hills and the sun crossing them.',
  'image:darkness': 'Black, and nothing else: the scene before any other.',
  'breath:gentle': 'In for four, out for six: a long, easy exhale.',
  'breath:equal': 'In for five, out for five.',
  'breath:box': 'In, hold, out, hold: four seconds each.',
  'breath:478': 'In for four, hold for seven, out for eight.',
  'breath:none': 'The guided breathing stops; the scene rests.',
  'heart:resting': 'A heart at rest, about sixty a minute, varying a little on its own.',
  'heart:calm': 'A slow heart that quickens a little as you breathe in and eases as you breathe out.',
  'heart:none': 'The heartbeat stops.',
  'image:ocean': 'Open water under the day: the sun and the stars on it, rising with the breath.',
  'image:mountains': 'Peaks in layers, mist in the valleys gathering with the breath.',
  'image:space': 'Deep sky and slow light, a nebula that opens with the breath.',
  'image:earth': 'The planet from far off, its air glowing with the breath.',
  'image:yours': 'A plain picture to start from: add your own.',
  'text:quote': 'A few words from an old voice.',
  'sound:yours': 'A recording of your own.',
  'score:three-chimes': 'Three bells, six seconds apart, to begin.',
  'score:settling': 'Posture, eyes, breath: a line at a time, with pauses.',
  'score:slow-breaths': 'One slow breath: in for four, out for six.',
  'score:random-bell': 'Quiet, then a soft bell at an unknown moment.',
  'score:focus-round': 'Twenty-five minutes of focus, five of rest.',
  'score:micropractice-minute': 'A soft bell, and a micropractice to rest with for a minute.',
  'score:micropractices': lines(
    'Something small to notice.',
    'A soft bell each minute brings a small thing to try, such as feeling your feet or listening for the furthest sound.',
    'Do it for as long as it interests you, then rest until the next bell.',
  ),
  'score:turning-word-minute': 'A soft bell, and a turning word to rest with for a minute.',
  'score:there': 'Twenty short lines, one after another.',
  'score:turning-words': lines(
    'A question to look into.',
    'A soft bell each minute brings a line that turns your attention back to what is here. Look, rather than work out an answer.',
    'Stay with the line until the next bell, or let it go and simply sit.',
  ),
  'score:passage-minute': 'A soft bell, and a Buddhist passage to rest with for a minute.',
  'score:passages': lines(
    'A line from the teachings.',
    'A soft bell each minute brings a passage from the Buddhist teachings, by chance, with where it is from.',
    'Read it once, slowly. Let it be there while you sit, without working out what it means.',
  ),
  'score:sit': lines(
    'Quiet, from bell to bell.',
    'Find a way of sitting that is upright and at ease. Rest your attention on the breath. When you notice you have been thinking, come back.',
    'Three bells open the sit, and one ends it.',
  ),
  'score:breathe': lines(
    'In for four, out for six.',
    'Let your breath follow the sound and the scene: in as they rise, out as they fall. The long, easy breath out helps the body settle.',
    'If the pace does not suit you, breathe as you like and simply listen.',
  ),
  'score:reset': 'A few minutes to stop and breathe.',
  'score:morning': 'A soft bell marks the middle of the sit.',
  'score:body-scan': 'Attention moves through the body, head to feet.',
  'score:metta': 'Wishes of kindness, widening from yourself to everyone.',
  'score:loving-kindness': lines(
    'From yourself to everyone.',
    'Wish yourself well, then someone you love, someone you barely know, someone you find difficult, and at last everyone.',
    'A soft bell brings each wish. Read it, then repeat it quietly to yourself until the next. If one feels like too much today, go back to one that comes easily.',
  ),
  'score:mindful-bell': lines(
    'A soft bell now and then.',
    'Leave it running while you go about your day. A bell rings every ten to twenty minutes, never quite when you expect it.',
    'When you hear it, stop for a breath or two, notice where you are, and go on.',
  ),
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
  'score:micropractices',
  'score:passages',
  'score:turning-words',
  'score:loving-kindness',
  'score:mindful-bell',
  'score:three-chimes',
  'score:settling',
  'score:focus-round',
  'score:slow-breaths',
  'score:random-bell',
  'score:micropractice-minute',
  'score:passage-minute',
  'score:turning-word-minute',
  'score:there',
];
const rank = (id: string): number => order.indexOf(id) + 1;
objs.sort((a, b) => rank(a.id) - rank(b.id));

export const builtins: readonly Obj[] = objs;
