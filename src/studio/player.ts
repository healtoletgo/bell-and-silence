// The player: the scene (scene.ts: an image, or Darkness before any), the words over it
// (legible.ts), the controls, and the clock that runs the practice.

import { stayAwake } from '../awake.ts';
import { ClockWatch } from '../bells/clock.ts';
import * as B from '../bells/index.ts';
import { $, closest, ctx2d, el, fail, KEY_OWNERS, noteError, reducedMotion, setTime, toast } from '../dom.ts';
import { textFades } from '../ease.ts';
import type { Patch } from '../engine/index.ts';
import { Bug, Said } from '../errors.ts';
import { ICONS, iconButton } from '../icons.ts';
import type { Open } from '../link.ts';
import { playing, type Wanted } from '../native.ts';
import { deviceSilent, readDeviceVolume } from '../native-sit.ts';
import { pill } from '../pill.ts';
import type { Layout, Range } from '../score/index.ts';
import * as K from '../score/index.ts';
import { circleAt, coverTop, type Theme, theme } from '../theme.ts';
import { amend, forget } from '../time/db.ts';
import * as T from '../time/session.ts';
import { Breathing, choices } from './breathing.ts';
import { hereSaid } from './devices.ts';
import { mediaUrl } from './media.ts';
import { moonPhase } from './moon.ts';
import { leavePlaying, pushPlaying } from './nav.ts';
import { DEFAULT_SCENE, type SceneSpec, type Signals, Stage, sceneOf } from './scene.ts';
import { sitOf } from './sit.ts';
import { page } from './sky.ts';
import { durationOf, needsText, S, tryLayout } from './store.ts';
import { twice } from './twice.ts';

/** One stretch of playback from a position: Play, Resume and End each start one. */
interface Stretch {
  /** the audio-clock time of position 0 */
  t0: number;
  /** the position it started from */
  at: number;
  /** false once it has ended: anything still loading for it is dropped */
  live: boolean;
  /** sound-file events already started */
  scheduled: Set<number>;
  sources: AudioBufferSourceNode[];
  /** this stretch's sound-file bus, faded when the stretch ends */
  sounds: GainNode;
  /** when it began (performance.now()): a stretch whose sound has not started by STUCK_MS is stuck */
  began: number;
  /** a stretch begun again on a new sound after one stuck */
  again: boolean;
  /** its sound is called running, but the clock stands still */
  frozen: boolean;
  /** begun again by watchClock, which does so once: after that it is a tap's */
  remade: boolean;
}
/** How long a stretch may wait for its sound before the player says so and a tap makes the sound again. */
const STUCK_MS = 1500;
/** Playing, but the sound's clock does not move: iOS can hold the sound with no error, or call it
 * running while its clock stands still (`frozen`, kept by watchClock). */
const stuck = (p: Playing): boolean =>
  p.state === 'playing' &&
  !!p.stretch &&
  (!B.sounding() || p.stretch.frozen) &&
  performance.now() - p.stretch.began > STUCK_MS;
const soundClock = new ClockWatch();
/**
 * Every frame: whether the sound's clock moves. One that stands still though the sound is called
 * running is made again at once, without waiting for a tap; if the new one stands still too, the player says so.
 */
function watchClock(p: Playing): void {
  const still = soundClock.still(B.now(), performance.now());
  const r = p.stretch;
  if (p.state !== 'playing' || !r) return;
  r.frozen = B.sounding() && still > STUCK_MS;
  if (!r.frozen || r.remade || !stuck(p)) return;
  unstick(p, false);
  if (p.stretch) p.stretch.remade = true;
  toast('The sound had stopped. It was started again.');
}
/** While stuck, by a tap or by watchClock: make the sound again and play on from where it is, on the new clock. */
function unstick(p: Playing, tapped = true): void {
  const r = p.stretch;
  if (!r) return;
  const at = posOf(p);
  endStretch(p, 0);
  // the body's sound was built on the old context: let it go, the next step builds it on the new one
  p.body.hush();
  B.restartAudio();
  playFrom(p, at, LEAD, tapped);
}
type State = 'preparing' | 'playing' | 'paused';
interface Playing {
  id: string;
  /** the sky it began under: Day or Night, and the moon's phase then; it keeps them to the end */
  theme: Theme;
  moon: number;
  /** this play's own number, drawn when it starts: what its scenes compose by chance (a sky of its own) */
  seed: number;
  /** the duration asked */
  want: Range;
  /** what is remembered of this play (null: a preview, or not begun); see recording, below */
  session: T.Session | null;
  /** a resumed play: its session as it was closed before Resume (Discard leaves it as it was) */
  prior: T.Session | null;
  /** whether an open record of this play was written (Discard then removes it) */
  wrote: boolean;
  /** whether it is remembered: a score played as the whole, not a preview */
  remember: boolean;
  L: Layout;
  /** what it sounds, worked out once */
  sounds: Sounds;
  patches: Map<string, Patch>;
  /** its lock screen picture has gone to the shell (sit.ts) */
  pictured?: boolean;
  /** a bell that cannot be felt was said (sit.ts) */
  unfelt?: boolean;
  state: State;
  stretch: Stretch | null;
  /** the position while paused (playing, it is read off the clock) */
  held: number;
  /** the position last drawn, so a strike draws its ripples once */
  drawn: number;
  /** the text event showing, by index */
  showing: number;
  /** the scenes: the image reached, crossfading */
  stage: Stage;
  /** the body that breathes with it, guided by its breaths */
  body: Breathing;
  /** the sound's level, for the scene */
  meter: B.Meter;
  ripples: number[];
  tick: number;
  /** moves the body while the page is hidden (no frames are drawn then) */
  hiddenTick: number;
  /** the sound stayed held after it was made again, and that was said */
  toldStuck?: boolean;
  /** its completion was told to the shell (once per stretch) */
  toldComplete?: boolean;
}
let player: Playing | null = null;
/** Each channel's volume (a pill), made once when the player is installed. */
const volumes = new Map<B.Channel, HTMLElement>();
let frame = 0;
/** Seconds between pressing Play (or Resume) and the first sound. */
const LEAD = 0.35;
/** hush's fade: End starts the closing after it, so the closing falls in quiet */
const HUSH = 2;

/** Preview anything: a bell in the bell player, anything else in the player, not remembered. */
export function preview(id: string): void {
  if (K.kindOf(S, id) === 'bell') strike(id);
  // played as the whole: a score gets its own duration (anything else ignores it)
  else startPlayer(id, durationOf(id), false).catch((err: unknown) => fail(['play', K.displayName(S, id)], err));
}
/** Strike a bell, once, as it is now. */
export const strike = (id: string): void => B.strikeBell(K.patchOf(S, id));
/** Whether a score can be played as the whole (laid out as L): something in it, and room for it. */
export const playable = (id: string, L: Layout | null): boolean => !!L?.fits && K.contents(S, id).length > 0;
/** Play a score as the whole, at its own duration: remembered as a session; what cannot be played is not. */
export function playWhole(id: string): void {
  if (!playable(id, tryLayout(id).L)) return;
  startPlayer(id, durationOf(id), true).catch((err: unknown) => fail(['play', K.displayName(S, id)], err));
}

// ---------- recording: a play remembered as a session (src/time) ----------
/** What Done left, while its Resume may still continue it: a new play makes it final. */
let pendingResume: Left | null = null;
/** The session now, written once it is kept (until then it is the player's alone): a failure to write is said, and the practice plays on. */
function record(p: Playing, s: T.Session): void {
  p.session = s;
  if (!T.kept(s)) return;
  write(p, s);
}
/** Write a session as it is (open, or closed by Done): the player's own; what Time wrote meanwhile (notes, rating) stays. */
function write(p: Playing, s: T.Session): void {
  p.session = s;
  p.wrote = true;
  amend(s.id, (k) => T.withKept(s, k)).catch((err: unknown) => fail('remember this session', err));
}
/** A play's own number, drawn fresh each time it starts. */
const newSeed = (): number => Math.floor(Math.random() * 2 ** 31) + 1;
/** A session left by Done before its end: enough to play on from where it was, as it was laid out. */
interface Left {
  id: string;
  L: Layout;
  patches: Map<string, Patch>;
  at: number;
  /** the play's own number: the same sky when it is resumed */
  seed: number;
  /** the duration asked */
  want: Range;
  /** its session, when it is remembered: Resume continues it */
  session: T.Session | null;
  /** whether it is remembered (played as the whole) */
  remember: boolean;
}

/** The practice being laid out to play: a failure then is of it, though no player is open yet. */
let starting: string | null = null;
/** Play it as the whole, for the duration it is given (a range is drawn here, once). */
async function startPlayer(id: string, len: Range, remember: boolean): Promise<void> {
  starting = id;
  let L: Layout;
  const patches = new Map<string, Patch>();
  try {
    L = K.layout(S, id, len, K.BY_CHANCE);
    // snapshot the bells now: edits made while it plays never reach it
    for (const ev of L.events) if (ev.kind === 'bell' && !patches.has(ev.id)) patches.set(ev.id, K.patchOf(S, ev.id));
  } catch (err) {
    fail(['play', K.displayName(S, id)], err);
    return;
  } finally {
    starting = null;
  }
  pendingResume = null;
  await openPlayer({ id, L, patches, at: 0, seed: newSeed(), want: len, session: null, remember });
}

/** Open the player on a laid-out practice and play it from `from.at` (0, or where Back left it). */
async function openPlayer(from: Left): Promise<void> {
  const { id, L, patches } = from;
  if (!L.fits) {
    toast(`Too short to play: this ${needsText(L.required)}.`);
    return;
  }
  stopPlayer(true);
  // a place of its own over the page: Back (the player's, Esc, the browser's) closes it
  pushPlaying();
  const p: Playing = {
    id,
    theme: theme(),
    moon: moonPhase(Date.now()),
    seed: from.seed,
    want: from.want,
    session: from.session,
    prior: from.session,
    wrote: false,
    remember: from.remember,
    L,
    sounds: soundsOf(L),
    patches,
    state: 'preparing',
    stretch: null,
    held: 0,
    drawn: 0,
    showing: -1,
    stage: new Stage(),
    body: new Breathing(Math.floor(Math.random() * 2 ** 31)),
    meter: B.meter(),
    ripples: [],
    tick: 0,
    hiddenTick: 0,
  };
  player = p;
  // opened again while it was fading out: it stays
  clearTimeout(leaving);
  $('player').classList.remove('leaving');
  $('player').hidden = false;
  coverTop($('player'));
  // each volume is offered where the practice has something for it: a breath that guides, a heart that beats
  for (const kind of ['breath', 'heart'] as const) {
    const v = volumes.get(kind);
    if (v) v.hidden = !p.sounds.has(kind);
  }
  $('pSession').hidden = false;
  document.body.style.overflow = 'hidden';
  $('pName').textContent = K.displayName(S, id);
  renderControls();
  if (!frame) frame = requestAnimationFrame(drawPlayer);
  try {
    await Promise.all([...patches.values()].map((x) => B.prepare(x)));
  } catch (err) {
    if (player !== p) return;
    // said first, while its practice is still open for the report
    fail('prepare the bell', err);
    // its place is left as any Back leaves it (the player closes on the way)
    leavePlaying();
    return;
  }
  if (player !== p) return;
  p.tick = window.setInterval(() => {
    if (p.stretch) scheduleSounds(p, p.stretch);
    // while it plays, the session is written every CHECKPOINT_MS: a crash loses at most that
    const s = p.session;
    if (s && s.how === null) {
      const now = Date.now();
      const r = T.reach(s, now, p.state === 'playing' ? posOf(p) : p.held);
      // written the moment it is kept, then every CHECKPOINT_MS (paused too: an open player is not
      // interrupted, however long it waits)
      if (T.kept(r) && (!T.kept(s) || now - s.written >= T.CHECKPOINT_MS)) record(p, r);
    }
  }, 250);
  p.hiddenTick = window.setInterval(breatheHidden, 100);
  playFrom(p, from.at, LEAD);
}

/** Tell the shell (the Lock Screen) where the session is. */
function tell(p: Playing, state: 'playing' | 'paused' | 'complete', at: number, lead = 0): void {
  if (state === 'playing') p.toldComplete = false;
  const length = Number.isFinite(p.L.length) ? p.L.length : null;
  const sit = state === 'playing' ? sitOf(p, lead) : {};
  playing({ id: p.id, name: K.displayName(S, p.id), state, at, length, ...sit });
  // the screen stays awake only while it plays
  stayAwake(state === 'playing');
}

/** The position in the practice: off the clock while playing, held while paused. */
function posOf(p: Playing): number {
  const r = p.stretch;
  if (p.state !== 'playing' || !r) return p.held;
  return Math.min(p.L.length, Math.max(r.at, B.now() - r.t0));
}
/**
 * Play from a position: every bell at or after it goes on the audio clock now (timers in a
 * hidden tab may be throttled, the clock is not); sound files are started a little ahead.
 */
function playFrom(p: Playing, at: number, lead: number, again = false): void {
  // a stretch begun afresh (not again after a stuck one) may say it is stuck once more
  if (!again) p.toldStuck = false;
  // remembered: the session opens at its first stretch; a later one reaches where it was, then begins
  if (p.remember) {
    const now = Date.now();
    record(
      p,
      p.session
        ? T.begin(T.reach(p.session, now, p.stretch ? posOf(p) : p.held), now, at)
        : T.start(S, p.id, p.L.item, p.want, now, at),
    );
  }
  readDeviceVolume();
  const ctx = B.ensureAudio().ctx;
  const sounds = ctx.createGain();
  sounds.connect(B.ensureAudio().master);
  tell(p, 'playing', at, lead);
  const r: Stretch = {
    t0: ctx.currentTime + lead - at,
    at,
    live: true,
    scheduled: new Set(),
    sources: [],
    sounds,
    began: performance.now(),
    again,
    frozen: false,
    remade: false,
  };
  p.stretch = r;
  p.state = 'playing';
  p.drawn = at;
  for (const ev of p.L.events) {
    if (ev.kind !== 'bell' || ev.t < at) continue;
    const patch = p.patches.get(ev.id);
    if (!patch) throw new Bug(`the bell at ${ev.t} s was never read`);
    if (B.prepared(patch)) B.strikeAt(patch, r.t0 + ev.t);
    else strikeLate(p, r, patch, r.t0 + ev.t);
  }
  scheduleSounds(p, r);
  renderControls();
}
/** A bell whose sound has to be made again first (the sound was started again at another rate, or the practice has
 * more kinds of bell than are kept): struck in its place if that is still to come, said if it is not. */
function strikeLate(p: Playing, r: Stretch, patch: Patch, when: number): void {
  B.prepare(patch)
    .then(() => {
      if (p.stretch !== r || p.state !== 'playing') return;
      if (B.now() > when + 1) noteError('strike a bell in time', new Error(`${patch.bell.name} was not ready`));
      else B.strikeAt(patch, when);
    })
    .catch((err: unknown) => fail(['prepare the bell', patch.bell.name], err));
}
/** Start the sound files that sound within the next 2 s, each at its place even if it is late. */
function scheduleSounds(p: Playing, r: Stretch): void {
  const ctx = B.ensureAudio().ctx;
  const ahead = Math.max(r.at, ctx.currentTime - r.t0) + 2;
  p.L.events.forEach((ev, i) => {
    if (ev.kind !== 'sound' || r.scheduled.has(i) || ev.t > ahead || ev.t + ev.len <= r.at) return;
    const choice = ev.choice;
    if (typeof choice !== 'object' || !choice) return;
    r.scheduled.add(i);
    mediaUrl(choice)
      .then((u) =>
        fetch(u).catch((err: unknown) => {
          throw new Said('its sound could not be fetched. Check your connection', { cause: err });
        }),
      )
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
        return res.arrayBuffer();
      })
      .then((a) => ctx.decodeAudioData(a))
      .then((buf) => {
        if (!r.live || p.stretch !== r) return;
        const when = r.t0 + ev.t;
        const start = Math.max(ctx.currentTime, when);
        const offset = start - when;
        if (offset >= buf.duration) return;
        const s = ctx.createBufferSource();
        s.buffer = buf;
        s.connect(r.sounds);
        s.start(start, offset);
        r.sources.push(s);
      })
      .catch((err) => fail(['play', choice.name], err));
  });
}
/** End a stretch: its sound files fade like the bells, and anything still loading for it is dropped. */
function endStretch(p: Playing, fade: number): void {
  const r = p.stretch;
  if (!r) return;
  p.stretch = null;
  r.live = false;
  const t = B.now();
  r.sounds.gain.setValueAtTime(r.sounds.gain.value, t);
  r.sounds.gain.linearRampToValueAtTime(0, t + fade);
  for (const s of r.sources) {
    try {
      s.stop(t + fade + 0.02);
    } catch {
      // quiet: it had already stopped, which is what was asked
    }
  }
  setTimeout(() => r.sounds.disconnect(), (fade + 0.1) * 1000);
}

// ---------- pause ----------
const canPause = (p: Playing): boolean => p.state !== 'preparing';
/** Played through: the one button now starts it again. */
const done = (p: Playing): boolean => p.state !== 'paused' && posOf(p) >= p.L.length;
/** Pause: hold the position and hush. Resume: play on from it. At the end: from the start again. */
function togglePause(): void {
  const p = player;
  if (!p || !canPause(p)) return;
  if (done(p)) {
    // again: the ended play is kept (as Done would), then a new play, under a sky of its own, and a session of its own
    const ended = p.session?.how === null ? T.leave(p.session, Date.now(), p.L.length) : null;
    if (ended) write(p, ended);
    p.seed = newSeed();
    p.session = null;
    p.prior = null;
    p.wrote = false;
    playFrom(p, 0, LEAD);
  } else if (p.state === 'paused') playFrom(p, p.held, LEAD);
  else {
    p.held = posOf(p);
    p.state = 'paused';
    if (p.session) record(p, T.reach(p.session, Date.now(), p.held));
    tell(p, 'paused', p.held);
    endStretch(p, HUSH);
    B.hush(HUSH);
    p.body.hush();
    renderControls();
  }
}
/** A press from elsewhere (the Lock Screen) asking for a state: it acts only if the session is not already so, and never starts one over. */
export function press(to: Wanted): void {
  const p = player;
  if (!p || !canPause(p) || done(p)) return;
  if ((to === 'paused') === (p.state === 'playing')) togglePause();
}
/** What is open in the player, as a link finds it (link.ts); null when nothing is. */
export function openSession(): (Open & { name: string }) | null {
  const p = player;
  if (!p) return null;
  const state = p.state === 'preparing' ? p.state : done(p) ? 'ended' : p.state;
  return { id: p.id, name: K.displayName(S, p.id), state };
}
/** Keep the open play as Done would, before another takes its place. */
export function keepAsDone(): void {
  const p = player;
  if (!p) return;
  const ended = closedNow(p, p.state === 'preparing' ? 0 : posOf(p));
  if (ended) write(p, ended);
}
function renderControls(): void {
  const p = player;
  const pause = $('pPause');
  const ended = !!p && done(p);
  const label = ended ? 'Again' : p?.state === 'paused' ? 'Resume' : 'Pause';
  // only what changed is written (this runs every frame)
  if (pause.title !== label) {
    pause.title = label;
    pause.setAttribute('aria-label', label);
    pause.innerHTML = ICONS[ended ? 'restart' : label === 'Pause' ? 'pause' : 'play'];
  }
  if (pause.disabled !== (!p || !canPause(p))) pause.disabled = !pause.disabled;
  // paused or ended, the way out is two words round the disc (a preview keeps nothing: Back only);
  // preparing, nothing has played, so Back alone (a practice that never starts must not trap you)
  const preparing = p?.state === 'preparing';
  const out = !!p && (preparing || p.state === 'paused' || ended);
  const left = $('pLeft');
  const right = $('pRight');
  left.hidden = !out;
  right.hidden = !out || !p.remember || preparing;
  const word = p && (!p.remember || preparing) ? 'Back' : discarding.armed ? 'Discard?' : 'Discard';
  if (left.textContent !== word) left.textContent = word;
  left.classList.toggle('armed', discarding.armed);
}

/** The last event of a kind reached: a text, an image, a breath or a heart lasts until the next of its kind. */
function lastAt(p: Playing, pos: number, kind: 'text' | 'image' | 'breath' | 'heart'): number {
  let found = -1;
  p.L.events.forEach((ev, i) => {
    if (ev.kind === kind && ev.t <= pos) found = i;
  });
  return found;
}
let swap = 0;
const still = reducedMotion;
/** The text changes: the one showing dissolves, then the next emerges. */
function showText(p: Playing, i: number): void {
  p.showing = i;
  const m = $('pMedia');
  clearTimeout(swap);
  // from here until the next text, or the end: how long it stays says how slowly it may come
  const now = posOf(p);
  const next = p.L.events.find((ev) => ev.kind === 'text' && ev.t > now)?.t ?? (p.L.length || Infinity);
  const { dissolve, emerge } = textFades(Math.max(0, next - now));
  m.style.setProperty('--dissolve', `${dissolve}s`);
  m.style.setProperty('--emerge', `${emerge}s`);
  if (m.classList.contains('show') && !still()) {
    m.classList.remove('show');
    swap = window.setTimeout(() => fillText(p, i), dissolve * 1000);
  } else fillText(p, i);
}
function fillText(p: Playing, i: number): void {
  const m = $('pMedia');
  const ev = p.L.events[i];
  if (!ev || player !== p) {
    m.classList.remove('show');
    return;
  }
  m.textContent = '';
  const said = typeof ev.choice === 'string' ? ev.choice : '';
  // a blank text: the words before it are gone, and nothing shows in their place
  if (!said.trim()) {
    m.classList.remove('show');
    return;
  }
  // a long passage is set smaller, so that it keeps to its own part of the sky
  const line = el('p', said.length > 170 ? 'longer' : said.length > 95 ? 'long' : null, said);
  // whose words they are stands on a line of its own, dash and all
  const source = /^([\s\S]*?)\s+(— [^—]+)$/.exec(said);
  if (source) line.replaceChildren(source[1] ?? '', el('span', 'by', source[2]));
  m.appendChild(line);
  void m.offsetWidth; // start from transparent, so it emerges
  m.classList.add('show');
}
/** The scene at a position: the image reached, or before any, the catalog's Darkness. */
function sceneAt(p: Playing, pos: number): { key: string; spec: SceneSpec } | null {
  const i = lastAt(p, pos, 'image');
  const choice = i >= 0 ? p.L.events[i]?.choice : (K.resolve(S, DEFAULT_SCENE, 'choices') ?? [])[0];
  if (!choice || typeof choice !== 'object') return null;
  return { key: i >= 0 ? `e${i}` : 'default', spec: sceneOf(choice) };
}

// ---------- the words over the scene ----------
let lastMs = 0;
/** The box the words actually take (their text, not their full-width row). */
function wordsBox(e: HTMLElement): DOMRect | null {
  if (e.hidden || !e.textContent?.trim()) return e.querySelector('svg') ? e.getBoundingClientRect() : null;
  const r = document.createRange();
  r.selectNodeContents(e);
  const b = r.getBoundingClientRect();
  return b.width && b.height ? b : null;
}

/** Played through: the position at the end and, while it plays, the clock past it (paused there, it is done). */
function isComplete(p: Playing, t: number): boolean {
  const total = p.L.length || 0;
  return total > 0 && t >= total && (!p.stretch || p.state !== 'playing' || B.now() - p.stretch.t0 >= total);
}
/** The body, guided by the breath the practice has reached, moved on by `dt` (it is heard as it moves). */
function breathe(p: Playing, t: number, dt: number): ReturnType<Breathing['step']> {
  const bi = lastAt(p, t, 'breath');
  // once the practice is complete the breath settles, and the breath and the heart fall quiet with the stage
  const complete = isComplete(p, t);
  // told here, not in drawing: a hidden page draws nothing, but the Lock Screen must still hear it
  if (complete && !p.toldComplete) {
    p.toldComplete = true;
    tell(p, 'complete', p.L.length || 0);
  }
  const breathId = bi >= 0 && !complete ? (p.L.events[bi]?.id ?? '') : null;
  const hi = lastAt(p, t, 'heart');
  const heartId = hi >= 0 && !complete ? (p.L.events[hi]?.id ?? '') : null;
  p.body.guide({
    breath: breathId ? K.breathOf(S, breathId) : null,
    voice: breathId ? (K.resolve(S, breathId, 'voice') ?? 'ocean') : 'ocean',
    heart: heartId ? K.heartOf(S, heartId) : null,
    complete,
  });
  return p.body.step(p.state === 'playing' ? dt : 0, B.now(), still());
}
/**
 * A hidden page draws no frames, but the practice is still heard: while hidden, a timer moves the
 * body on in their place (the bells are already on the audio clock).
 */
function breatheHidden(): void {
  const p = player;
  if (!p || !document.hidden || $('player').hidden) return;
  const nowMs = performance.now();
  const dt = lastMs ? (nowMs - lastMs) / 1000 : 0;
  lastMs = nowMs;
  breathe(p, posOf(p), dt);
}

function drawPlayer(nowMs: number): void {
  const p = player;
  if (!p || $('player').hidden) {
    frame = 0;
    lastMs = 0;
    return;
  }
  const dt = lastMs ? (nowMs - lastMs) / 1000 : 0;
  lastMs = nowMs;
  const cv = $('pRing');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const g = ctx2d(cv);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  watchClock(p);
  const t = posOf(p);
  const total = p.L.length || 0;
  // strikes between the last frame and this one start their resonance; the text follows the position
  if (p.state === 'playing' && p.stretch) {
    // the clock itself, not the position: before a stretch's first sound the position waits at its start
    const clock = B.now() - p.stretch.t0;
    for (const ev of p.L.events)
      if (ev.kind === 'bell' && ev.t >= p.drawn && ev.t <= clock) {
        p.meter.peak = 1e-9;
        p.ripples.push(nowMs);
      }
    if (clock >= p.drawn) p.drawn = clock + 1e-9;
  }
  const showing = lastAt(p, t, 'text');
  if (showing !== p.showing) showText(p, showing);
  // the controls change as the position passes the closing and the end
  renderControls();
  const level = B.meterStep(p.meter, dt);
  p.ripples = p.ripples.filter((r0) => nowMs - r0 < 4200);
  const sc = sceneAt(p, t);
  if (sc) p.stage.show(sc.key, sc.spec);
  const body = breathe(p, t, dt);
  const progress = total > 0 ? Math.min(1, t / total) : 0;
  const placed: Placed = { origin: cv.getBoundingClientRect(), media: wordsBox($('pMedia')) };
  const signals: Signals = {
    progress,
    at: t,
    seed: p.seed,
    circle: circleAt(p.theme, progress),
    moon: p.moon,
    strikes: p.ripples,
    level,
    ...body,
    words: wordsSignal(placed),
    now: nowMs,
    W,
    H,
    still: still(),
  };
  page.dim = signals.words.opacity;
  // a practice with words keeps the top of the sky for them, and the sun passes under
  page.crown = p.L.events.some((ev) => ev.kind === 'text') ? H * (H < 700 ? 0.41 : 0.345) : null;
  if (page.crown != null) $('pMedia').style.setProperty('--crown', `${page.crown}px`);
  $('pMedia').classList.toggle('onpicture', sc?.spec.draw === 'picture');
  const complete = isComplete(p, t);
  p.stage.draw(g, signals, dt, complete);
  const left = Math.max(0, total - t);
  const held = stuck(p);
  const unheard = drawSound();
  // made again and still held: that is a failure, said once with what the browser calls it
  if (held && p.stretch?.again && !p.toldStuck) {
    p.toldStuck = true;
    fail(
      'start the sound',
      new Said('the sound did not come back. Close other apps that are playing, then tap again', {
        cause: new Error(`the audio context is ${B.soundState() ?? 'stopped'}`),
      }),
    );
  }
  const said =
    p.state === 'preparing'
      ? 'preparing'
      : held
        ? B.soundState() === 'interrupted'
          ? 'sound interrupted · tap to start'
          : 'tap to start the sound'
        : complete
          ? ''
          : total > 0
            ? `${K.fmtClock(left)}${p.state === 'paused' ? ' · paused' : unheard ? ' · volume is off' : ''}`
            : unheard && p.state === 'playing'
              ? 'volume is off'
              : '';
  // set only when it changes: it is drawn every frame
  if ($('pTime').dataset['said'] !== said) {
    $('pTime').dataset['said'] = said;
    setTime($('pTime'), said);
  }
  frame = requestAnimationFrame(drawPlayer);
}
/** Where the words are, read once a frame: the canvas's place on the page, and the guidance's box. */
interface Placed {
  origin: DOMRect;
  media: DOMRect | null;
}
/** The guidance showing, for a scene that reflects it: its text, its box on the canvas, its opacity. */
function wordsSignal({ origin: o, media: b }: Placed): Signals['words'] {
  const m = $('pMedia');
  const text = m.textContent?.trim() ?? '';
  if (!text || !b) return { text: '', box: null, opacity: 0 };
  return {
    text,
    box: { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height },
    opacity: Number(getComputedStyle(m).opacity) || 0,
  };
}
function stopPlayer(silent: boolean): void {
  const p = player;
  if (!p) return;
  // replaced by another play before Close said so: its session ends here, stopped
  if (p.session?.how === null)
    record(p, T.close(T.reach(p.session, Date.now(), p.stretch ? posOf(p) : p.held), Date.now(), 'stopped'));
  player = null;
  playing(null);
  stayAwake(false);
  clearInterval(p.tick);
  clearInterval(p.hiddenTick);
  // the same ending as the bells: a 2 s fade (a quick one when another play replaces it)
  endStretch(p, silent ? 0.03 : HUSH);
  if (!silent) B.hush(HUSH);
  p.body.hush();
  clearTimeout(swap);
  $('pMedia').classList.remove('show');
  // what it did to the sky for its words goes with it: Home's sky is its own
  page.dim = 0;
  page.crown = null;
}
let leaving = 0;
/** Discard asked once: the same control now says "Discard?" and a second tap discards; anything else, or 4 s, returns it. */
const discarding = twice(
  () => leaveBy('discard'),
  4000,
  () => player && renderControls(),
);
/** How the player is being left: Done keeps the play, Discard keeps nothing of it. */
let answer: 'done' | 'discard' = 'done';
/** Leave by one of the two words (the way out goes by history: Back, then the player closes). */
function leaveBy(a: 'done' | 'discard'): void {
  answer = a;
  leavePlaying();
}
/** Esc, or the browser's Back: a play pauses; paused or ended, nothing is chosen for you. */
export function pauseByBack(): void {
  const p = player;
  if (p && canPause(p) && !done(p) && p.state === 'playing') togglePause();
}
/** The session as Done would keep it now: closed where the play is (null when no time was played). */
function closedNow(p: Playing, at: number): T.Session | null {
  return p.session?.how === null ? T.leave(p.session, Date.now(), at) : null;
}
/** Discard (already confirmed): nothing of this play is kept, and its record is dropped (a resumed play's earlier session stays as it was); Undo keeps it as Done would. */
function discard(p: Playing, c: T.Session | null): void {
  pendingResume = null;
  if (!c) return;
  const prior = p.prior;
  const added = T.timePlayed(c) - (prior ? T.timePlayed(prior) : 0);
  if (prior)
    amend(c.id, (k) => T.withKept({ ...prior, written: Date.now() }, k)).catch((err: unknown) =>
      fail('discard this session', err),
    );
  else if (p.wrote) forget(c.id, Date.now()).catch((err: unknown) => fail('discard this session', err));
  if (added <= 0) return;
  toast('Discarded.', {
    label: 'Undo',
    run: () => {
      amend(c.id, (k) => T.withKept({ ...c, written: Date.now() }, k)).catch((err: unknown) =>
        fail('keep this session', err),
      );
    },
  });
}
/** Close the player: the sound stops, and the page fades out before it is gone. */
export function closePlayer(): void {
  const p = player;
  const at = p && p.state !== 'preparing' ? posOf(p) : 0;
  const how = answer;
  answer = 'done';
  discarding.other();
  const ended = p ? closedNow(p, at) : null;
  if (p && how === 'discard') {
    discard(p, ended);
    // nothing of it is left for stopPlayer to end: it would keep again what was just dropped
    p.session = null;
  }
  // Done: kept as stopped (Resume makes it open again) or complete, however long it played
  else if (p && ended) write(p, ended);
  if (p && how === 'done' && ended?.how === 'stopped' && at > 1 && at < p.L.length - 1) {
    const left: Left = {
      id: p.id,
      L: p.L,
      patches: p.patches,
      at,
      seed: p.seed,
      want: p.want,
      session: p.session,
      remember: p.remember,
    };
    pendingResume = left;
    toast(`Stopped at ${K.fmtSeconds(Math.round(at))}.`, {
      label: 'Resume',
      run: () => {
        // a session begun since is the open one now: this one is final, and its Resume says so
        if (pendingResume !== left) {
          toast('You have started another session since, so this one cannot go on.');
          return;
        }
        openPlayer(left).catch((err: unknown) => fail('resume this', err));
      },
    });
  }
  stopPlayer(false);
  const pl = $('player');
  coverTop(null);
  pl.classList.add('leaving');
  clearTimeout(leaving);
  leaving = window.setTimeout(() => {
    pl.hidden = true;
    pl.classList.remove('leaving');
    document.body.style.overflow = '';
  }, LEAVE_MS);
}
/** How long the player takes to fade out (the stylesheet's --calm-page). */
const LEAVE_MS = 800;
/** What is playing (or was just asked for), for a failure's report: its shape, where it is and how it was drawn; no word of it. */
export function playingNow(): string | undefined {
  const p = player;
  if (!p) return starting === null ? undefined : `not begun\n${K.outline(S, starting, null)}`;
  const now = [
    `${p.state} at ${Math.round(posOf(p))}s`,
    p.theme,
    `seed ${p.seed}`,
    `sound ${B.soundState() ?? 'none'}`,
  ];
  return `${now.join(', ')}\n${K.outline(S, p.id, p.L)}`;
}
export const playerOpen = (): boolean => !$('player').hidden && !$('player').classList.contains('leaving');

export function installPlayer(): void {
  $('pLeft').addEventListener('click', () => {
    const p = player;
    if (!p) return;
    if (!p.remember || p.state === 'preparing') return leaveBy('done');
    discarding.tap();
  });
  // any other tap or key in the player puts Discard back as it was
  const other = (e: Event): void => {
    if (!closest(e.target, '#pLeft')) discarding.other();
  };
  $('player').addEventListener('pointerdown', other, { capture: true });
  document.addEventListener(
    'keydown',
    (e) => {
      if (playerOpen()) other(e);
    },
    { capture: true },
  );
  $('pRight').addEventListener('click', () => leaveBy('done'));
  $('pPause').addEventListener('click', togglePause);
  // the sound held from starting: the first tap anywhere in the player makes it again, and does only that
  $('player').addEventListener(
    'click',
    (e) => {
      if (!player || !stuck(player)) return;
      e.stopPropagation();
      unstick(player);
    },
    { capture: true },
  );
  // three volumes, one per channel, as the one slider (pill.ts); all the way left is off: the breath
  // and the heartbeat are then neither heard nor seen
  const NAME: Record<B.Channel, string> = { bells: 'Bells', breath: 'Breathing', heart: 'Heartbeat' };
  // the breath and the heartbeat are on while their volume is
  const follow = (c: B.Channel, x: number): void => {
    const on = x > B.VOLUME_MIN;
    if (c === 'breath') choices.breath = on;
    if (c === 'heart') choices.heart = on;
  };
  for (const c of B.CHANNELS) {
    const p = pill({
      label: NAME[c],
      range: [B.VOLUME_MIN, 0, 1],
      value: B.volume(c),
      // the fill says how loud; only off is a word
      text: (x) => (x <= B.VOLUME_MIN ? 'off' : ''),
      input: (x) => {
        B.setVolume(c, x);
        follow(c, x);
      },
    });
    p.el.classList.add(`v-${c}`);
    p.el.title = `${NAME[c]} volume. Slide it; all the way left is off.`;
    follow(c, B.volume(c));
    volumes.set(c, p.el);
    $('pSession').appendChild(p.el);
  }
  installSound();
  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || !playerOpen() || closest(e.target, KEY_OWNERS)) return;
    e.preventDefault();
    togglePause();
  });
}

/**
 * A thing's sound, as one button by its kind: a bell's Strike (its own glyph), a score's Play (the
 * whole, remembered as a session). A row and a page each draw this one.
 */
export function soundButton(id: string): HTMLButtonElement {
  if (K.kindOf(S, id) === 'bell') return iconButton('bell', `Strike ${K.displayName(S, id)}`, () => strike(id));
  const L = tryLayout(id).L;
  const play = iconButton('play', `Play ${K.displayName(S, id)}`, () => playWhole(id), 'play');
  play.disabled = !playable(id, L);
  // too short to play: red, as what cannot do its job on the score is
  if (L && !L.fits) {
    play.classList.add('short');
    play.title = `Too short to play: this ${needsText(L.required)}`;
  }
  return play;
}
/** A part of a score, played on its own to hear it: not remembered. */
export const previewButton = (id: string): HTMLButtonElement => iconButton('play', 'Play', () => preview(id));

/** What a practice sounds: our volumes that are for it, and whether it has sound files, which have none. */
type Sounds = ReadonlySet<B.Channel | 'file'>;
function soundsOf(L: Layout): Sounds {
  const out = new Set<B.Channel | 'file'>();
  for (const e of L.events) {
    if (e.kind === 'bell') out.add('bells');
    else if (e.kind === 'sound') out.add('file');
    else if (e.kind === 'breath' && K.breathOf(S, e.id)) out.add('breath');
    else if (e.kind === 'heart' && K.heartOf(S, e.id)) out.add('heart');
  }
  return out;
}
/** How loud the loudest of them is set, 0 to 1 (0: it sounds nothing, or all of it is off). */
const loudest = (sounds: Sounds): number =>
  Math.max(0, ...[...sounds].map((c) => (c === 'file' ? 1 : 1 - B.volume(c) / B.VOLUME_MIN)));
/** Draw the speaker as things stand; true: this practice sounds, and the device's own volume is off. */
let drawSound = (): boolean => false;

/**
 * The volumes, put away: one sign, the speaker, which shows about how loud it is, or that the device's own volume is off; a tap brings the
 * volumes, one for each thing the practice sounds. They close by the speaker, a tap on the sky, or Escape.
 */
function installSound(): void {
  const panel = $('pSession');
  const b = el('button', 'iconbtn psound');
  b.type = 'button';
  b.setAttribute('aria-controls', 'pSession');
  $('player').insertBefore(b, panel);
  const off = el('p', 'pdevice');
  off.id = 'pDevice';
  off.hidden = true;
  panel.prepend(off);
  let drawn = '';
  const draw = (): boolean => {
    const x = player ? loudest(player.sounds) : 0;
    const unheard = x > 0 && deviceSilent();
    const waves = x <= 0 || unheard ? 0 : x > 0.5 ? 2 : 1;
    // every frame: written only as it changes
    const now = `${waves} ${unheard}`;
    if (now === drawn) return unheard;
    drawn = now;
    const d = waves
      ? ['M15.2 9.3a3.8 3.8 0 0 1 0 5.4', 'M17.8 6.9a7.2 7.2 0 0 1 0 10.2'].slice(0, waves)
      : ['M16 9.5l5 5M21 9.5l-5 5'];
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9.8v4.4h3L11 18V6L6.5 9.8z" fill="currentColor"/>${d.map((w) => `<path d="${w}"/>`).join('')}</svg>`;
    b.classList.toggle('unheard', unheard);
    off.textContent = unheard ? `This ${hereSaid()}’s volume is off. Turn it up with the volume buttons.` : '';
    off.hidden = !unheard;
    // beside its label, which stays one of those a report may name (failure.ts)
    if (unheard) b.setAttribute('aria-describedby', off.id);
    else b.removeAttribute('aria-describedby');
    return unheard;
  };
  drawSound = draw;
  const show = (on: boolean): void => {
    panel.toggleAttribute('data-up', on);
    $('player').classList.toggle('sounding', on);
    b.setAttribute('aria-expanded', String(on));
  };
  b.title = 'Volumes';
  b.setAttribute('aria-label', b.title);
  b.addEventListener('click', () => {
    const on = !panel.hasAttribute('data-up');
    show(on);
    // by the keyboard, the first volume next
    if (on && b.matches(':focus-visible')) panel.querySelector<HTMLInputElement>('.pill:not([hidden]) input')?.focus();
  });
  // turned up or down while the app was behind another
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && player) readDeviceVolume();
  });
  $('player').addEventListener('pointerdown', (e) => {
    if (panel.hasAttribute('data-up') && !closest(e.target, '#pSession, button')) show(false);
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !panel.hasAttribute('data-up')) return;
      e.stopPropagation();
      show(false);
      b.focus();
    },
    { capture: true },
  );
  show(false);
  draw();
}
