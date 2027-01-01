// The Sync page (DESIGN.md, "Sync"), from Home's ⋯: this device, your other devices and Apple Health or
// Health Connect, each a name, how it stands and a line of your sessions; + to add one (Add, Join);
// and Export everything and Import at the foot, under a line. What it says is worked out in sync-state.ts; your
// devices are devices.ts, Health is health.ts.
import { $, el, fail, noteError } from '../dom.ts';
import { ICONS, type IconName } from '../icons.ts';
import { digest, isGone } from '../merge.ts';
import { appKind, shell } from '../native.ts';
import { healthName } from '../native-health.ts';
import { type Page, page, part as section } from '../pages.ts';
import { list, row } from '../row.ts';
import * as K from '../score/index.ts';
import type { Device } from '../sync.ts';
import { everything, onKept } from '../time/db.ts';
import { isOther, type OtherSession } from '../time/other.ts';
import { type Sat, sameSessions } from '../time/same.ts';
import * as T from '../time/session.ts';
import { daySaid, numberSaid } from '../time/words.ts';
import {
  canScan,
  deviceId,
  devices,
  devicesLeft,
  devicesOpened,
  hereSaid,
  joinCode,
  joinPending,
  lastSync,
  network,
  onDevices,
  onJoined,
  removeDevice,
  removedSaid,
  scanned,
  syncPressed,
  syncsRead,
  wasRemoved,
} from './devices.ts';
import {
  allowHealth,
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
import { keptFiles } from './media.ts';
import { back, go } from './nav.ts';
import { onOthers, others, othersRead } from './others.ts';
import { keptObjects, onKeptObjects, VERSION } from './store.ts';
import {
  adds,
  type Glance,
  type HealthRow,
  healthCannot,
  healthRow,
  healthWhen,
  type NewHere,
  newHere,
  newSaid,
  owedSaid,
  removeAsked,
  sentence,
  stretches,
  tooLargeSaid,
} from './sync-state.ts';
import { exportEverything, type Imported, importFile } from './transfer.ts';
import { render, ui } from './ui.ts';
import { zones } from './zones.ts';

type Part = 'add' | 'join' | null;
let part: Part = null;
/** Whether Import was pressed: its words and the file's button show, until the page is left. */
let importing = false;
/** What an Import brought or why it failed, until the page is left. */
let imported: Imported | null = null;
/** The rows unfolded, by key. */
const unfolded = new Set<string>();
/** The device whose removal is asked, by its id; put back by folding its row or leaving. */
let asking: string | null = null;
/** Why Scan could not, on Join. */
let scanFailed = '';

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
const NEARBY = (): string =>
  android()
    ? 'To allow it: Settings › Apps › Bell & Silence › Permissions › Nearby devices.'
    : 'To allow it: Settings › Privacy & Security › Local Network › Bell & Silence.';

// ---------- the parts ----------
/** A button of words, in a pill. */
function word(text: string, run: () => void, icon?: IconName): HTMLButtonElement {
  const b = el('button', 'sword');
  b.type = 'button';
  if (icon) b.insertAdjacentHTML('afterbegin', ICONS[icon]);
  b.append(el('span', null, text));
  b.addEventListener('click', run);
  return b;
}
/** Buttons side by side, and a quiet line of words. */
const buttons = (...b: HTMLElement[]): HTMLElement => {
  const d = el('div', 'btns');
  d.append(...b);
  return d;
};
const quiet = (text: string, cls = 'plede'): HTMLElement => el('p', cls, text);
/** The page's head, and its shell (pages.ts); where its words go. */
const head = (title: string, line = '', acts: HTMLElement[] = [], column = '592px'): Page =>
  page('sync', { title, line, acts, column, sky: true });
interface Row {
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
    name: r.name,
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
/** An icon of the app's family, as a row's sign. */
function sign(name: IconName): HTMLElement {
  const i = el('span', 'sicon');
  i.innerHTML = ICONS[name];
  return i;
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
  if (!shell && first) out.acts = word('Sync now', syncPressed);
  // a browser can tell the others only on a press, so it offers none
  if (shell) out.moreActs = removeActs(d, last?.at, now);
  return out;
}

/** Remove, and once pressed the question, with Remove again under it: that one removes. */
function removeActs(d: Seen, at: number | undefined, now: number): HTMLElement {
  const box = el('div', 'sremove');
  const asked = asking === d.id;
  if (asked) {
    const q = el('p', 'sask', removeAsked(d.name, at, otherDevices().length > 1, hereSaid(), now));
    q.setAttribute('role', 'alert');
    box.append(q);
  }
  const b = word('Remove', () => {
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
      fail(['remove', d.name], err);
    }
    drawSync();
  });
  b.classList.add('danger');
  b.dataset['key'] = `remove:${d.id}`;
  box.append(b);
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
  const stop = android() ? 'To stop, open Health Connect.' : `To stop: ${WHERE_IOS}.`;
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
  more.push(stop);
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
  if (change) out.moreActs = change;
  if (stands === 'showing' || stands === 'off') {
    out.say = `Your sessions do not go there${stands === 'off' ? ', and other apps’ are not shown' : ''}.${android() ? '' : ` To allow it: ${WHERE_IOS}.`}`;
    if (change) {
      out.acts = word('Open Health Connect', showHealthConnect);
      delete out.moreActs;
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
const toJoin = (replace = false): void => go({ view: 'sync', part: 'join' }, replace);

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
  const can = adds(h, healthWrote());
  const more = can.length > 1 || healthCannot(h);
  const plus = el('button', 'iconbtn splus');
  plus.type = 'button';
  plus.innerHTML = ICONS.plus;
  plus.title = more ? 'Add' : 'Join a device';
  plus.setAttribute('aria-label', plus.title);
  plus.addEventListener('click', () => (more ? go({ view: 'sync', part: 'add' }) : toJoin()));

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
  if (glance.blocked) words.push(quiet(NEARBY(), 'plede warn'));

  // on a native this device has a name of its own, and its kind stands beside it (or at its end)
  const here = `This ${hereSaid()}`;
  const own = shell ? devices()[0] : undefined;
  const named = own && !isGone(own) && own.kind !== 'browser' ? own.name : '';
  const me: Row = {
    key: 'here',
    lead: isPhone() ? 'phone' : shell ? 'computer' : 'browser',
    name: named || here,
    ...(named ? { when: here } : {}),
    line: { mine: myLine(new Set()), others: [] },
    far: 0,
  };
  if (hr && (h.read === 'on' || h.read === 'unknown') && me.line) me.line.others = theirs();
  const rows = yours
    .sort((a, b) => (lastSync(b.id)?.at ?? 0) - (lastSync(a.id)?.at ?? 0))
    .map((d, i) => deviceRow(d, i === 0, now));
  if (hr) rows.push(healthRowOf(hr));
  rows.sort((a, b) => a.far - b.far);
  const here_ = section(named ? here : '', [list([rowOf(me)])], true);
  here_.classList.add('here');
  words.push(here_);

  const pending = joinPending() ? [buttons(word('Sync now', syncPressed))] : [];
  if (rows.length) words.push(section('Syncs with', [list(rows.map(rowOf)), ...pending]));
  else {
    const add = more
      ? word(`Add a device or ${healthName()}`, () => go({ view: 'sync', part: 'add' }))
      : word('Join a device', () => toJoin());
    add.classList.add('go');
    words.push(
      section('Your other devices', [
        quiet('Each gets what the others have, over your own network. Nothing goes over the internet.'),
        buttons(...(pending.length ? [word('Sync now', syncPressed)] : [add])),
      ]),
    );
  }
  fill(made, ...words, copyPart());
}

/** A copy of everything in one file: out, and back in. */
function copyPart(): HTMLElement {
  const out = word('Export', exportEverything, 'out');
  out.title = 'Export everything';
  const into = word(
    'Import',
    () => {
      importing = !importing;
      if (!importing && !imported?.busy) imported = null;
      drawSync();
    },
    'into',
  );
  into.setAttribute('aria-expanded', String(importing));
  into.dataset['key'] = 'import';
  const words: HTMLElement[] = [quiet('Everything of yours. Anyone who has the file can read it.'), buttons(out, into)];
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
  return section('A copy in one file', words);
}

function addPage(): void {
  const h = healthNow();
  const H = healthName();
  const items: HTMLLIElement[] = [];
  const item = (lead: IconName, title: string, about: string, run: () => void): void => {
    items.push(row({ name: title, lead: sign(lead), say: [el('span', null, about)], tap: run }));
  };
  for (const a of adds(h, healthWrote()))
    if (a === 'join')
      item('phone', 'Join a device', 'Each then gets what the other has, over your own network.', () => toJoin(true));
    else if (a === 'allow')
      item(
        'heart',
        `Allow ${H}`,
        `Your sessions go there, with names${android() ? ' and notes' : ', notes and ratings'}. Apps you allow there can read them. Sessions from other apps are shown here. ${H} asks which of the two you allow.`,
        allow,
      );
    else
      item(
        'heart',
        'Install or update Health Connect',
        'Needed before your sessions can go there. Google Play opens; then come back.',
        allow,
      );
  const words: HTMLElement[] = [section('', [list(items)])];
  if (healthCannot(h))
    words.push(quiet('This phone’s Health Connect cannot keep meditation sessions yet. A system update may add it.'));
  fill(head('Add'), ...words);
}

function joinPage(): void {
  const col = el('div', 'sjoin');
  const here = hereSaid();
  const net = network();
  if (!shell)
    col.append(
      el('p', 'sbig', 'On your phone or tablet, scan the code your other device shows.'),
      el('p', null, 'There: Sync, then + to join a device. Point the camera here at its code, and open the link.'),
      el('p', null, 'A computer’s browser cannot scan. Use the desktop app.'),
    );
  else if (net.asking)
    col.append(
      el('p', 'sbig', 'Your devices sync with each other over your own network. Nothing goes over the internet.'),
    );
  else if (!net.allowed)
    col.append(
      el(
        'p',
        'sbig',
        `Bell & Silence is not allowed to use your local network, so this ${here} cannot reach your other devices.`,
      ),
      el('p', null, NEARBY()),
    );
  else {
    const code = joinCode();
    col.append(
      el('p', 'sbig', 'Scan this with your other device.'),
      el('p', null, 'On it: Sync, then +, then Scan.'),
      el('p', 'dim', 'Or its camera, for the website.'),
    );
    if (code.qr) col.append(code.qr);
    else if (code.noAddress)
      col.append(
        el(
          'p',
          'ssay warn',
          `There is no code: this ${here} has no address on a Wi-Fi network. Join one, then come back.`,
        ),
      );
    if (canScan()) {
      const scen = el('p', 'scen');
      scen.append(
        word('Scan its code instead', () => {
          scanFailed = '';
          scanned().catch((err: unknown) => {
            // left meanwhile: nowhere on the page to say it
            if (ui.view !== 'sync' || part !== 'join') return fail('join your other device', err);
            scanFailed = err instanceof Error ? err.message : String(err);
            noteError('scan the code of your other device', err);
            drawSync();
          });
        }),
      );
      col.append(scen);
    }
    if (scanFailed) col.append(el('p', 'ssay warn scen', `Could not join: ${scanFailed.replace(/\.$/, '')}.`));
    if (code.qr) col.append(el('p', 'scen dim', 'Works once, for two minutes. Then a new one shows.'));
  }
  fill(head('Join a device'), col);
}

/** Draw the page as it is now (nothing, when it is not shown), keeping its place and focus. */
export function drawSync(): void {
  if (ui.view !== 'sync') return;
  const root = $('sync');
  const at = root.querySelector('.words')?.scrollTop ?? 0;
  const focus = document.activeElement instanceof HTMLElement ? document.activeElement.dataset['key'] : undefined;
  if (part === 'add') addPage();
  else if (part === 'join') joinPage();
  else mainPage();
  for (const box of root.querySelectorAll<HTMLElement>('.sline')) drawLine(box);
  const words = root.querySelector('.words');
  if (words) words.scrollTop = at;
  if (focus) root.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
}

export function showSync(next: Part): void {
  const came = ui.view !== 'sync';
  if (came) {
    imported = null;
    importing = false;
    unfolded.clear();
    asking = null;
    keptRead = false;
  }
  if (next !== part) scanFailed = '';
  const turned = came || next !== part;
  ui.view = 'sync';
  part = next;
  if (next !== 'join') devicesLeft();
  render();
  const words = $('sync').querySelector('.words');
  if (turned && words) words.scrollTop = 0;
  devicesOpened(next === 'join');
  lookHealth();
  refresh();
}

export function installSync(): void {
  onDevices(refresh);
  onJoined(() => {
    if (ui.view === 'sync' && part === 'join') back();
  });
  onHealth(drawSync);
  onOthers(drawSync);
  onKept(refresh);
  onKeptObjects(refresh);
  new ResizeObserver(() => {
    for (const box of $('sync').querySelectorAll<HTMLElement>('.sline')) drawLine(box);
  }).observe($('sync'));
}
