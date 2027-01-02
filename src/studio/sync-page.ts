// The Sync page (DESIGN.md, "Sync"), from Home's ⋯: this device, your other devices and Apple Health or
// Health Connect, each a name, how it stands and a line of your sessions; + to add one (Add, Join);
// and Export everything and Import at the foot, under a line. What it says is worked out in sync-state.ts; your
// devices are devices.ts, Health is health.ts.
import { $, el, fail, noteError, spoken } from '../dom.ts';
import { ICONS, type IconName } from '../icons.ts';
import type { CodeView } from '../join.ts';
import { digest, isGone } from '../merge.ts';
import { appKind, cameraRefused, shell } from '../native.ts';
import { healthName } from '../native-health.ts';
import { focusTitle, type Page, page, part as section } from '../pages.ts';
import { list, row } from '../row.ts';
import * as K from '../score/index.ts';
import type { Device } from '../sync.ts';
import { everything, onKept } from '../time/db.ts';
import { isOther, type OtherSession } from '../time/other.ts';
import { type Sat, sameSessions } from '../time/same.ts';
import * as T from '../time/session.ts';
import { daySaid, numberSaid } from '../time/words.ts';
import {
  deviceId,
  deviceName,
  devices,
  devicesLeft,
  devicesOpened,
  hereSaid,
  joinNo,
  joinNow,
  lastSync,
  nearbyNo,
  nearbyNow,
  nearbyOn,
  network,
  onDevices,
  onJoined,
  removeDevice,
  removedSaid,
  scanned,
  syncNow,
  syncsRead,
  wasRemoved,
} from './devices.ts';
import {
  allowHealth,
  disconnectHealth,
  healthFailed,
  healthKnown,
  healthNow,
  healthOwed,
  healthSending,
  healthWrote,
  lookHealth,
  onHealth,
  showHealthConnect,
} from './health.ts';
import { type AddState, addWords, type CameraPage, cameraPage, questionWords } from './join-page.ts';
import { keptFiles } from './media.ts';
import { back, go } from './nav.ts';
import { onOthers, others, othersRead } from './others.ts';
import { keptObjects, onKeptObjects, VERSION } from './store.ts';
import {
  announce,
  buttons,
  howToAllow,
  leaveRename,
  nameField,
  nameSaid,
  onRename,
  penButton,
  quiet,
  renaming,
  settingsButton,
  sign,
  startRename,
  whileDrawing,
  word,
} from './sync-parts.ts';
import {
  disconnectAsked,
  type Glance,
  type HealthRow,
  healthAsked,
  healthRow,
  healthWhen,
  type NewHere,
  nearbyEnded,
  newHere,
  newSaid,
  owedSaid,
  type Question,
  question,
  sentence,
  stretches,
  tooLargeSaid,
} from './sync-state.ts';
import { exportEverything, type Imported, importFile } from './transfer.ts';
import { render, ui } from './ui.ts';
import { zones } from './zones.ts';

type Part = 'add' | 'ask' | 'scan' | null;
let part: Part = null;
/** Whether Import was pressed: its words and the file's button show, until the page is left. */
let importing = false;
/** What an Import brought or why it failed, until the page is left. */
let imported: Imported | null = null;
/** The rows unfolded, by key. */
const unfolded = new Set<string>();
/** The device whose removal is asked, by its id; put back by folding its row or leaving. */
let asking: string | null = null;
/** Why Scan could not, on Add: said by its button. */
let scanFailed: AddState['scan'] = null;

// ---------- what is kept, read when it changes ----------
/** Your closed sessions, as they are now. */
let mine: T.Session[] = [];
/** What is new here since each device's last sync, by its id. */
let news = new Map<string, NewHere>();
let reading = false;
let again = false;
/** Whether what is kept, what is new and the last syncs are read: until then the page claims nothing. */
let keptRead = false;
async function readKept(): Promise<void> {
  await syncsRead;
  const sessions = (await everything()).filter((k) => isGone(k) || k.how !== null);
  mine = sessions.filter((k): k is T.Session => !isGone(k));
  const ids = devices()
    .filter((d) => !isGone(d) && d.id !== deviceId() && lastSync(d.id)?.had)
    .map((d) => d.id);
  const next = new Map<string, NewHere>();
  if (ids.length) {
    const files = await keptFiles();
    const now = await digest({ objects: keptObjects(), sessions, files: files.keys() });
    const sizes = new Map([...files].map(([id, b]) => [id, b.size]));
    for (const id of ids) {
      const had = lastSync(id)?.had;
      if (had) next.set(id, newHere(now, had, { sessions, sizes }));
    }
  }
  news = next;
  keptRead = true;
}
/** Read again what is kept, and draw: one reading at a time. */
function refresh(): void {
  if (ui.view !== 'sync') return;
  if (reading) {
    again = true;
    return;
  }
  reading = true;
  readKept()
    .then(() => drawSync())
    .catch((err: unknown) => fail('read what is kept here', err))
    .finally(() => {
      reading = false;
      if (again) {
        again = false;
        refresh();
      }
    });
}

// ---------- the words ----------
const android = (): boolean => appKind() === 'Android';
const isPhone = (): boolean => android() || appKind() === 'iPhone';
const day = (ms: number, now: number): string =>
  daySaid(ms, now, zones()).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase());
const civil = (ms: number): string => K.fmtCivil(new Date(ms));
const OPEN_IT = 'Open Bell & Silence on it, on this network.';
const WHERE_IOS = 'Settings › Health › Data Access & Devices';

// ---------- the parts ----------
/** The page's head, and its shell (pages.ts); where its words go. */
const head = (title: string, line = '', acts: HTMLElement[] = [], column = '592px'): Page =>
  page('sync', { title, line, acts, column, sky: true });
interface Row {
  /** an act at the row's end */
  tail?: HTMLElement;
  /** in place of the name */
  field?: Node;
  key: string;
  /** its sign: what kind of thing it is */
  lead: IconName;
  name: string;
  when?: string;
  /** under the name, quiet */
  note?: HTMLElement;
  /** under it, what there is to do (warn: it went wrong) */
  say?: string;
  warn?: boolean;
  acts?: HTMLElement;
  more?: string[];
  moreActs?: HTMLElement;
  line?: LineData;
  /** how far behind it is: the order of the rows */
  far: number;
}
/** What a row's line draws: your sessions (and which it lacks), and other apps' beside them. */
interface LineData {
  mine: { at: number; lacks: boolean }[];
  others: number[];
}
const lines = new WeakMap<Element, LineData>();
const NS = 'http://www.w3.org/2000/svg';
/** A line's height across its wave. */
const wave = (x: number): number => 20 - (5 + 4 * Math.sin(x / 31 + 0.6) + 2 * Math.sin(x / 13));
/** Draw a line to its width: one path for each thing it shows, however many sessions. */
function drawLine(box: HTMLElement): void {
  const data = lines.get(box);
  const W = box.clientWidth;
  if (!data || !W) return;
  const n = Math.max(1, Math.floor(W / 8.5));
  const s = stretches(n, Date.now(), data.mine, data.others);
  const step = W / n;
  const broken = new Set(s.gaps);
  const along = (x0: number, x1: number): string => {
    const k = Math.max(1, Math.ceil((x1 - x0) / 2));
    return `M${Array.from({ length: k + 1 }, (_, i) => {
      const x = x0 + ((x1 - x0) * i) / k;
      return `${x.toFixed(1)} ${wave(x).toFixed(1)}`;
    }).join('L')}`;
  };
  let solid = '';
  let dotted = '';
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (j < n && broken.has(j) === broken.has(i)) j++;
    const d = along(i * step, j * step);
    if (broken.has(i)) dotted += d;
    else solid += d;
    i = j;
  }
  const mid = (i: number): number => (i + 0.5) * step;
  const dots = s.dots
    .map((i) => `M${(mid(i) - 2.6).toFixed(1)} ${wave(mid(i)).toFixed(1)}a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0z`)
    .join('');
  const strokes = s.strokes.map((i) => `M${(mid(i) - 1.3).toFixed(1)} ${(wave(mid(i)) + 7.9).toFixed(1)}h2.6`).join('');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} 33`);
  svg.setAttribute('aria-hidden', 'true');
  for (const [cls, d] of [
    ['lsolid', solid],
    ['lgap', dotted],
    ['ldots', dots],
    ['loth', strokes],
  ] as const) {
    if (!d) continue;
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', cls);
    p.setAttribute('d', d);
    svg.append(p);
  }
  box.replaceChildren(svg);
}

/** A Sync row, drawn as every row is (row.ts). */
function rowOf(r: Row): HTMLLIElement {
  const line = r.line && (r.line.mine.length || r.line.others.length) ? el('span', 'sline') : null;
  if (line && r.line) lines.set(line, r.line);
  const open = unfolded.has(r.key);
  const say = r.note ? [r.note] : [];
  if (r.say) say.push(el('span', `ssay${r.warn ? ' warn' : ''}`, r.say));
  const more = r.acts ? [r.acts] : [];
  if (r.more && open) {
    const box = el('div', 'smore');
    for (const m of r.more) box.append(el('p', null, m));
    if (r.moreActs) box.append(r.moreActs);
    more.push(box);
  }
  const li = row({
    name: r.field ?? r.name,
    ...(r.tail ? { tail: r.tail } : {}),
    lead: sign(r.lead),
    ...(line ? { line } : {}),
    ...(r.when ? { word: r.when } : {}),
    say,
    more,
    ...(r.more
      ? {
          expanded: open,
          tap: () => {
            if (open) unfolded.delete(r.key);
            else unfolded.add(r.key);
            asking = null;
            drawSync();
          },
        }
      : {}),
  });
  const top = li.querySelector<HTMLElement>('button.ropen');
  if (top) top.dataset['key'] = r.key;
  return li;
}
/** Sessions as Time counts them: one, however many apps kept it (time/same.ts). */
let counted: { others: readonly OtherSession[]; mine: T.Session[]; list: Sat[] } | null = null;
/** Worked out once until either list changes. */
function sats(): Sat[] {
  const o = others();
  if (!counted || counted.others !== o || counted.mine !== mine)
    counted = { others: o, mine, list: sameSessions(mine, o) };
  return counted.list;
}
/** The sessions only other apps have: when each began. */
const theirs = (): number[] => sats().flatMap((x) => (isOther(x.s) ? [x.s.start] : []));
/** The apps with a record of a session only other apps have. */
const apps = (): number =>
  new Set(sats().flatMap((x) => (isOther(x.s) ? [x.s.source.id, ...x.also.map((a) => a.source.id)] : []))).size;
const myLine = (lacks: ReadonlySet<string>): LineData['mine'] =>
  mine.map((s) => ({ at: T.startedAt(s), lacks: lacks.has(s.id) }));

interface Seen {
  id: string;
  name: string;
  kind: Device['kind'];
}
const otherDevices = (): Seen[] =>
  devices().flatMap((d) => (isGone(d) || d.id === deviceId() ? [] : [{ id: d.id, name: d.name, kind: d.kind }]));

function deviceRow(d: Seen, first: boolean, now: number): Row {
  const last = lastSync(d.id);
  const n = news.get(d.id);
  const said = n ? newSaid(n) : '';
  const version = last?.version;
  let say = '';
  let warn = false;
  if (last?.failed) {
    say = `Could not sync at ${civil(last.failed.at)}: ${last.failed.why.replace(/\.$/, '')}.`;
    warn = true;
  } else if (version !== undefined && version > VERSION)
    say = `Update this ${hereSaid()}. Until then it gets nothing new from there.`;
  else if (version !== undefined && version < VERSION) say = 'It had an older version when they last synced.';
  else if (said) say = `${said}. ${OPEN_IT}`;
  else if (!last?.at) say = OPEN_IT;
  if (n?.tooLarge.length) say = `${say} ${tooLargeSaid(n.tooLarge)}`.trim();
  const out: Row = {
    key: d.id,
    lead: d.kind,
    name: d.name,
    when: last?.at ? `Synced ${day(last.at, now)}, ${civil(last.at)}` : '',
    say,
    warn,
    more: [
      shell
        ? 'Syncs by itself when Bell & Silence is open on both, on the same network.'
        : 'Syncs when you press Sync now, with Bell & Silence open on it, on the same network.',
    ],
    far: last?.at ? (said || last.failed ? now - last.at : 0) : Number.MAX_SAFE_INTEGER,
  };
  if (last?.at) {
    const lacks = new Set(n?.sessions ?? []);
    out.line = { mine: myLine(lacks), others: [] };
  }
  if (!shell && first) out.acts = word('Sync now', syncNow);
  // a browser can tell the others only on a press, so it offers none
  if (shell) out.moreActs = disconnectActs(d, last?.at, now);
  return out;
}

/** Disconnect, and once pressed the question, with Disconnect again under it: that one does it. */
function disconnectActs(d: Seen, at: number | undefined, now: number): HTMLElement {
  const box = el('div', 'sremove');
  const asked = asking === d.id;
  if (asked) {
    const q = el('p', 'sask', disconnectAsked(d.name, at, otherDevices().length > 1, hereSaid(), now));
    q.setAttribute('role', 'alert');
    box.append(q);
  }
  const b = word(
    'Disconnect',
    () => {
      if (!asked) {
        asking = d.id;
        drawSync();
        return;
      }
      asking = null;
      unfolded.delete(d.id);
      try {
        removeDevice(d.id);
      } catch (err) {
        fail(['disconnect', d.name], err);
      }
      drawSync();
    },
    { key: `disconnect:${d.id}`, label: `Disconnect ${d.name}` },
  );
  box.append(b);
  return box;
}

/** Health's Disconnect, asked in its place as a device's is. */
function healthActs(H: string): HTMLElement {
  const box = el('div', 'sremove');
  const asked = asking === 'health';
  if (asked) {
    const words = healthAsked(H, !android());
    const q = el('p', 'sask', words.ask);
    q.setAttribute('role', 'alert');
    box.append(q);
    if (words.also) box.append(el('p', null, words.also));
  }
  box.append(
    word(
      'Disconnect',
      () => {
        if (!asked) {
          asking = 'health';
          drawSync();
          return;
        }
        asking = null;
        unfolded.delete('health');
        disconnectHealth()
          // its row says so
          .then(() => spoken(`${H} disconnected.`))
          .catch((err: unknown) => fail(`disconnect ${H}`, err));
      },
      { key: 'disconnect:health', label: `Disconnect ${H}` },
    ),
  );
  return box;
}

/** Health's row, in each way it stands. */
function healthRowOf(stands: HealthRow): Row {
  const h = healthNow();
  const H = healthName();
  const owed = new Set(healthOwed());
  const owes = owed.size;
  const reads = h.read === 'on' || h.read === 'unknown';
  const found = reads ? theirs() : [];
  const from = apps();
  const writes = stands === 'sent' || stands === 'owed';
  const note = el('span', 'ssay');
  if (writes) note.append('Gets your sessions. ');
  if (found.length) {
    const mark = el('i', 'smark');
    mark.setAttribute('aria-hidden', 'true');
    note.append(mark, ` ${numberSaid(found.length)} from ${from} other app${from === 1 ? '' : 's'}, only shown.`);
  } else if (writes && (!reads || othersRead()))
    note.append(reads ? 'None from other apps found.' : 'Showing other apps’ is not allowed.');
  const change = android() ? word('Open Health Connect', showHealthConnect) : undefined;
  const more = writes
    ? [`${android() ? 'Names and notes' : 'Names, notes and ratings'} go with them. Practices and bells do not.`]
    : [];
  if (reads) more.push('Other apps’ sessions are not kept, and Bell & Silence sends them to no other device.');
  if (reads && android() && h.history !== 'on')
    more.push('You see those from 30 days before you first allowed Health Connect.');
  if (reads && othersRead() && !found.length)
    more.push(
      android()
        ? 'If you expect some, look in Health Connect.'
        : `If you expect some, look in ${WHERE_IOS} › Bell & Silence.`,
    );
  const out: Row = {
    key: 'health',
    lead: 'heart',
    name: H,
    when: healthWhen(stands, owes, healthSending()),
    more,
    line: { mine: myLine(writes ? owed : new Set(mine.map((s) => s.id))), others: found },
    far: stands === 'sent' ? 0 : 1,
  };
  if (note.textContent) out.note = note;
  const acts = el('div', 'smoreacts');
  acts.append(...(change ? [change] : []), healthActs(H));
  out.moreActs = acts;
  if (stands === 'showing' || stands === 'off') {
    out.say = `Your sessions do not go there${stands === 'off' ? ', and other apps’ are not shown' : ''}.${android() ? '' : ` To allow it: ${WHERE_IOS}.`}`;
    if (change) {
      out.acts = word('Open Health Connect', showHealthConnect);
      out.moreActs = healthActs(H);
    }
  } else if (stands === 'owed') out.say = owedSaid(H, healthSending(), healthFailed());
  else if (stands === 'update') {
    out.say = 'Health Connect needs to be installed or updated first.';
    out.acts = word('Install or update Health Connect', allow);
  }
  return out;
}

function allow(): void {
  allowHealth(() => {
    // from Add: back to the list, where its row now is, while sessions are still being sent
    if (ui.view === 'sync' && part === 'add') back();
  }).catch((err: unknown) => fail(`connect ${healthName()}`, err));
}
const toAdd = (): void => {
  // what ended before is not said again on a new visit
  hush();
  scanFailed = null;
  go({ view: 'sync', part: 'add' });
};

// ---------- the page ----------
/** Put the page's words in, in place of those it had. */
function fill(made: Page, ...words: HTMLElement[]): void {
  if (!made.body) throw new Error('the Sync page has nowhere for its words');
  made.body.replaceChildren(...words);
}
function mainPage(): void {
  const now = Date.now();
  const h = healthNow();
  const net = network();
  const yours = otherDevices();
  const owed = healthOwed();
  const owes = owed.length;
  const hr = isPhone() ? healthRow(h, owed, healthWrote()) : null;
  const ready = keptRead && (!isPhone() || healthKnown());
  const plus = el('button', 'iconbtn splus');
  plus.type = 'button';
  plus.innerHTML = ICONS.plus;
  plus.title = 'Add';
  plus.setAttribute('aria-label', plus.title);
  plus.dataset['key'] = 'plus';
  plus.addEventListener('click', toAdd);

  const glance: Glance = {
    here: hereSaid(),
    version: VERSION,
    blocked: !net.allowed && !net.asking && yours.length > 0,
    devices: yours.map((d) => {
      const n = news.get(d.id);
      return { name: d.name, last: lastSync(d.id), news: n ? newSaid(n) : '', tooLarge: !!n?.tooLarge.length };
    }),
    health: { name: healthName(), row: hr, owed: owes },
    ...(wasRemoved() ? { removed: removedSaid() } : {}),
  };
  // no claim before what it rests on is read
  const made = head('Sync', ready ? sentence(glance) : '', [plus], '900px');
  const said = made.line;
  said.setAttribute('role', 'status');
  if (!ready) {
    fill(made, copyPart());
    return;
  }

  const words: HTMLElement[] = [];
  const ended = saidNow();
  if (ended) words.push(el('p', 'stell snote', ended));
  announce(ended ?? '');
  if (glance.blocked) words.push(quiet(howToAllow(), 'plede warn'), ...settingsButton());

  // this device: its name, which the pencil changes, and what kind it is
  const here = `This ${hereSaid()}`;
  const said_ = el('span', 'ssay', nameSaid());
  said_.setAttribute('role', 'status');
  const name = el('span', null, deviceName());
  name.addEventListener('click', startRename);
  const me: Row = {
    key: 'here',
    lead: isPhone() ? 'phone' : shell ? 'computer' : 'browser',
    name: deviceName(),
    field: renaming ? nameField(said_) : name,
    when: here,
    tail: penButton(),
    line: { mine: myLine(new Set()), others: [] },
    far: 0,
  };
  if (renaming) me.note = said_;
  if (hr && (h.read === 'on' || h.read === 'unknown') && me.line) me.line.others = theirs();
  const rows = yours
    .sort((a, b) => (lastSync(b.id)?.at ?? 0) - (lastSync(a.id)?.at ?? 0))
    .map((d, i) => deviceRow(d, i === 0, now));
  if (hr) rows.push(healthRowOf(hr));
  rows.sort((a, b) => a.far - b.far);
  const mine_ = section(here, [list([rowOf(me)])], true);
  mine_.classList.add('here');
  words.push(mine_);

  if (rows.length) words.push(section('Syncs with', [list(rows.map(rowOf))]));
  else {
    const add = word('Add a device', toAdd, { icon: 'plus' });
    add.classList.add('go');
    words.push(
      section('Your other devices', [quiet('Each gets what the others have, over your own Wi-Fi.'), buttons(add)]),
    );
  }
  fill(made, ...words, copyPart());
}

/** A copy of everything in one file: out, and back in. */
function copyPart(): HTMLElement {
  return section('A copy in one file', copyWords(quiet('Everything of yours. Anyone who has the file can read it.')));
}
function copyWords(about?: HTMLElement): HTMLElement[] {
  const out = word('Export', exportEverything, { icon: 'out' });
  out.title = 'Export everything';
  const into = word(
    'Import',
    () => {
      importing = !importing;
      if (!importing && !imported?.busy) imported = null;
      drawSync();
      camera?.box.querySelector<HTMLElement>('[data-key="Import"]')?.setAttribute('aria-expanded', String(importing));
    },
    { icon: 'into' },
  );
  into.setAttribute('aria-expanded', String(importing));
  const words: HTMLElement[] = [...(about ? [about] : []), buttons(out, into)];
  if (importing || imported) {
    const run = word('Choose a file', () =>
      importFile(
        (i) => {
          imported = i;
          drawSync();
        },
        () => {
          render();
          refresh();
        },
      ),
    );
    run.disabled = !!imported?.busy;
    words.push(
      quiet('Import adds what is in a file. Where both have the same thing, the later change or deletion stays.'),
      buttons(run),
    );
  }
  if (imported) {
    const done = quiet(imported.words, `sout${imported.bad ? ' warn' : ''}`);
    done.setAttribute('role', 'status');
    words.push(done);
  }
  return words;
}

// ---------- which stands ----------
/** How the last join ended, by number or by code. */
/** By code and by number each keep their own: the later of the two is what is said. */
let byCode: CodeView['said'] = null;
let byNumber: CodeView['said'] = null;
let latest: CodeView['said'] = null;
function lastSaid(): CodeView['said'] {
  const [c, n] = [joinNow().said, nearbyNow().said];
  if (c !== byCode) latest = c ?? latest;
  if (n !== byNumber) latest = n ?? latest;
  byCode = c;
  byNumber = n;
  return latest && (latest === c || latest === n) ? latest : (c ?? n);
}
/** Those gone from the screen: + was pressed after them, or a question has stood since. */
const heard = new WeakSet<object>();
/** What has ended so far is not said again. */
function hush(): void {
  for (const s of [joinNow().said, nearbyNow().said]) if (s) heard.add(s);
}
function saidNow(): string | null {
  const s = lastSaid();
  return s && !heard.has(s) ? nearbyEnded(s.outcome, s.name) : null;
}
const asked = (): Question | null => question(joinNow(), nearbyNow(), !shell);

/** Since when Add has looked and found nothing; 20 s, and it says so. */
let lookingSince = 0;
let longTimer = 0;
const LONG_MS = 20_000;
function addPage(): void {
  const found = nearbyNow().rows.length;
  if (found) lookingSince = 0;
  else if (!lookingSince) {
    lookingSince = Date.now();
    clearTimeout(longTimer);
    longTimer = window.setTimeout(drawSync, LONG_MS + 100);
  }
  fill(
    head('Add'),
    ...addWords({
      allow,
      said: saidNow(),
      long: !!lookingSince && Date.now() - lookingSince >= LONG_MS,
      camera: hasCamera,
      scanPage: () => go({ view: 'sync', part: 'scan' }),
      scan: scanFailed,
      scanCode,
      files: () => copyWords(),
    }),
  );
}

/** The app's Scan. What it said before goes as it is pressed again. */
function scanCode(): void {
  scanFailed = null;
  scanned()
    .catch((err: unknown) => {
      // left meanwhile: nowhere on the page to say it
      if (ui.view !== 'sync' || part !== 'add') return fail('join your other device', err);
      scanFailed = cameraRefused(err) ? 'refused' : { why: err instanceof Error ? err.message : String(err) };
      noteError('scan the code of your other device', err);
    })
    .finally(() => {
      drawSync();
      // what it says, and what to press, are under the code: often below the screen's edge
      if (scanFailed)
        $('sync').querySelector('.code')?.parentElement?.lastElementChild?.scrollIntoView({ block: 'nearest' });
    });
}

/** A website: whether there is a camera to scan with, asked once on Add. */
let hasCamera: boolean | null = null;
function lookForCamera(): void {
  if (shell || hasCamera !== null || !navigator.mediaDevices?.enumerateDevices) return;
  navigator.mediaDevices
    .enumerateDevices()
    .then((all) => {
      hasCamera = all.some((d) => d.kind === 'videoinput');
      drawSync();
    })
    .catch((err: unknown) => noteError('ask whether there is a camera (Scan is offered)', err));
}

/** The website's camera page, while it stands. */
let camera: CameraPage | null = null;
function scanPage(): void {
  if (camera) return;
  head('Add');
  camera = cameraPage({
    read: () => {
      // a question takes this page's place (drawSync); an older app's code is said on Add
      if (!asked()) leave();
    },
    back,
    failed: (err) => {
      fail('read a code with the camera', err);
      leave();
    },
    files: () => copyWords(),
  });
  // what is under it cannot be reached by keyboard or screen reader
  under(true);
  $('sync').append(camera.box);
  camera.box.querySelector<HTMLElement>('.cc')?.focus({ preventScroll: true });
}
const under = (inert: boolean): void => {
  for (const e of $('sync').querySelectorAll<HTMLElement>(':scope > header.head, :scope > .words')) e.inert = inert;
};
function closeCamera(): void {
  if (camera) under(false);
  camera?.close();
  camera = null;
}

/** Back, once, however often the page is drawn before it lands. */
let leaving = false;
/** A join has just ended well: back to Sync itself. */
let toMain = false;
function leave(): void {
  if (leaving) return;
  leaving = true;
  back();
}

/** Draw the page as it is now (nothing, when it is not shown), keeping its place and the keyboard. */
export function drawSync(): void {
  // on the way back to Sync after a join, the pages passed are not drawn or said
  if (ui.view !== 'sync' || (toMain && part !== null)) return;
  const q = asked();
  // a question says more than what ended, or a scan that failed, before it
  if (q) {
    scanFailed = null;
    hush();
  }
  // a question takes a page of its own, so that Back, Escape and a swipe answer No
  if (q && part !== 'ask' && !leaving) {
    go({ view: 'sync', part: 'ask' }, part === 'scan');
    return;
  }
  if (!q && part === 'ask') {
    leave();
    return;
  }
  const root = $('sync');
  const words = (): HTMLElement | null => root.querySelector('.words');
  const at = words()?.scrollTop ?? 0;
  const now = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const held = now && root.contains(now) ? now : null;
  const key = held?.dataset['key'];
  const caret = held instanceof HTMLInputElement ? [held.selectionStart, held.selectionEnd] : null;
  whileDrawing(() => {
    if (part === 'scan') scanPage();
    else if (part === 'ask') {
      if (q) fill(head(q.title), questionWords(q));
    } else if (part === 'add') addPage();
    else mainPage();
  });
  for (const box of root.querySelectorAll<HTMLElement>('.sline')) drawLine(box);
  const scroller = words();
  if (scroller) scroller.scrollTop = at;
  if (!held) return;
  const to =
    (key ? root.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`) : null) ??
    (held.isConnected ? held : null);
  // what was held is gone: the title, which answers nothing by a stray press
  if (to) to.focus({ preventScroll: true });
  else focusTitle(root);
  if (caret && to instanceof HTMLInputElement) to.setSelectionRange(caret[0] ?? null, caret[1] ?? null);
}

export function showSync(next: Part): void {
  const came = ui.view !== 'sync';
  const was = came ? null : part;
  // the page went back by itself, its question over: nobody said No to one that has come since
  const byItself = leaving;
  leaving = false;
  if (came) {
    imported = null;
    importing = false;
    unfolded.clear();
    asking = null;
    keptRead = false;
    scanFailed = null;
    lookingSince = 0;
    announce('');
  }
  const turned = came || next !== part;
  if (turned) {
    leaveRename();
    closeCamera();
    asking = null;
  }
  ui.view = 'sync';
  part = next;
  // Back from a question answers No (once the new part is set: No draws the page)
  if (was === 'ask' && next !== 'ask' && !byItself) {
    if (joinNow().attempt) joinNo();
    else if (nearbyNow().attempt) nearbyNo();
  }
  if (next !== 'add') devicesLeft();
  if (next !== 'add') lookingSince = 0;
  if (toMain) {
    if (next === null) toMain = false;
    else {
      leave();
      return;
    }
  }
  render();
  const words = $('sync').querySelector('.words');
  if (turned && words) words.scrollTop = 0;
  // another page of Sync: its title, as an opened page's (the camera keeps its Cancel)
  if (turned && !came && next !== 'scan') focusTitle($('sync'));
  devicesOpened(next === 'add');
  if (next === 'add') lookForCamera();
  lookHealth();
  refresh();
}

/** Another page is shown: the camera is let go, the code's token with it. */
export function leftSync(): void {
  leaveRename();
  closeCamera();
  devicesLeft();
  lookingSince = 0;
  leaving = false;
  toMain = false;
}

export function installSync(): void {
  const live = el('p', 'vh');
  live.id = 'syncLive';
  live.setAttribute('aria-live', 'polite');
  // outside the page: its words are moved and replaced as it is drawn
  document.body.append(live);
  nearbyOn({
    shown: () => ui.view === 'sync',
    adding: () => ui.view === 'sync' && part === 'add' && !asked(),
    changed: drawSync,
  });
  onRename(drawSync);
  onDevices(refresh);
  onJoined(() => {
    if (ui.view !== 'sync' || part === null) return;
    toMain = true;
    leave();
  });
  onHealth(drawSync);
  onOthers(drawSync);
  onKept(refresh);
  onKeptObjects(refresh);
  new ResizeObserver(() => {
    for (const box of $('sync').querySelectorAll<HTMLElement>('.sline')) drawLine(box);
  }).observe($('sync'));
  // a message stands under the page's words, never over a button or the code (a failure, on every page that scrolls)
  new ResizeObserver(([e]) => {
    const h = e?.borderBoxSize[0]?.blockSize ?? 0;
    document.documentElement.style.setProperty('--said', h ? `${Math.ceil(h) + 26}px` : '0px');
  }).observe($('toast'));
}
