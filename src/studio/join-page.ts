// Add, a join's question and the website's camera: the screens of joining a device (DESIGN.md,
// "Devices", "Joining"). What they say is worked out in sync-state.ts; how a join goes is join.ts,
// driven by devices.ts. sync-page.ts decides which of them stands.
import { el, fail } from '../dom.ts';
import { APP_PAGE } from '../link.ts';
import { shell } from '../native.ts';
import { healthName } from '../native-health.ts';
import { part as section } from '../pages.ts';
import { list, row } from '../row.ts';
import {
  canScan,
  deviceName,
  hereSaid,
  joinCode,
  joinNo,
  joinNow,
  joinYes,
  nearbyNo,
  nearbyNow,
  nearbyPress,
  nearbyYes,
  network,
} from './devices.ts';
import { healthNow, healthWrote } from './health.ts';
import { type Scan, scanHere } from './scan.ts';
import {
  announce,
  buttons,
  howToAllow,
  leadOf,
  nameField,
  nameSaid,
  penButton,
  quiet,
  renaming,
  settingsButton,
  sign,
  startRename,
  word,
} from './sync-parts.ts';
import { adds, healthCannot, NOT_OURS, onWifi, type Question, WAY } from './sync-state.ts';

// ---------- Add ----------
export interface AddState {
  allow(): void;
  /** how the last join ended; null: nothing to say */
  said: string | null;
  /** why the app's Scan could not: the camera refused, or in words; null: it could */
  scan: 'refused' | { why: string } | null;
  /** nothing has been found for 20 s */
  long: boolean;
  /** a website: whether this computer or phone has a camera (null: not yet known) */
  camera: boolean | null;
  /** the website's camera page */
  scanPage(): void;
  /** the app's Scan, pressed */
  scanCode(): void;
  /** Export and Import, where neither can join */
  files(): HTMLElement[];
}

/** A line with the words ⋯ as the button it names. */
function way(text: string): HTMLElement {
  const p = el('p', 'plede hint');
  const [before = '', after] = text.split('⋯');
  p.append(before);
  if (after !== undefined) {
    const dots = el('span', null, '⋯');
    dots.setAttribute('role', 'img');
    dots.setAttribute('aria-label', 'More');
    p.append(dots, after);
  }
  return p;
}
const big = (text: string): HTMLElement => el('p', 'sbig', text);
const told = (said: string): HTMLElement => el('p', 'stell', said);

/** What the website says where it has no camera to scan with. */
export const noCamera = (): string => (/iPhone|iPad|Android|Mobi/.test(navigator.userAgent) ? 'phone' : 'computer');
export const instead = (files: HTMLElement[]): HTMLElement[] => [
  quiet(`Use the app on this ${noCamera()}. Or move things once: export here, and import on the other device.`),
  ...files,
];

function healthPart(allow: () => void): HTMLElement[] {
  const h = healthNow();
  const H = healthName();
  const rows = adds(h, healthWrote()).map((a) => {
    const update = a === 'update';
    const b = word(update ? 'Install or update' : 'Connect', allow, {
      key: 'connect',
      label: update ? `Install or update ${H}` : `Connect ${H}`,
    });
    return row({
      name: H,
      lead: sign('heart'),
      say: [
        el(
          'span',
          null,
          update
            ? 'Needed before your sessions can go there. Google Play opens; then come back.'
            : 'Gets your sessions. Other apps’ show here.',
        ),
      ],
      tail: b,
    });
  });
  const out: HTMLElement[] = rows.length ? [section('', [list(rows)])] : [];
  if (healthCannot(h))
    out.push(quiet('This phone’s Health Connect cannot keep meditation sessions yet. A system update may add it.'));
  return out;
}

/** The rings going out from the mark, while it looks. */
function rings(): HTMLElement {
  const i = el('span', 'seek');
  // where a redraw finds them, not from their start again
  const at = Date.now() % 3000;
  i.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${[0, 1, 2]
    .map((k) => `<circle class="rg" cx="24" cy="24" r="23" style="animation-delay:${-at - k * 1000}ms"/>`)
    .join(
      '',
    )}<g transform="translate(14 16.5) scale(.2)"><circle cx="50" cy="13" r="12" fill="var(--gilded)"/><path d="M8 34H92A42 38 0 0 1 8 34Z" fill="var(--mark)"/></g></svg>`;
  return i;
}

/** The app's devices part: what is found on this Wi-Fi, and under it the code. */
function wifiParts(o: AddState): HTMLElement[] {
  const here = hereSaid();
  const net = network();
  const code = joinCode();
  const rows = nearbyNow().rows;
  const said = o.said;
  const w = onWifi({
    here,
    wifi: !code.noAddress,
    asking: net.asking,
    allowed: net.allowed,
    how: howToAllow(),
    me: deviceName(),
    found: rows.map((r) => r.name),
    long: o.long,
  });
  const parts: Node[] = [];
  if (w.kind === 'blocked') {
    parts.push(told(w.tell));
    if (w.more) parts.push(quiet(w.more));
    if (!net.asking && !net.allowed) parts.push(...settingsButton());
    announce(said ?? w.tell);
    return [section('On this Wi-Fi', parts as Node[]), blank(w.foot)];
  }
  const items = rows.map((r) => {
    const join = word('Join', () => nearbyPress(r.id), { key: `join:${r.id}`, label: `Join ${r.name}` });
    join.classList.add('go');
    return row({ name: r.name, lead: sign(leadOf(r.name)), tail: join });
  });
  if (w.looking) items.push(row({ name: el('span', 'looking', w.looking), lead: rings() }));
  parts.push(list(items), hintOf(w, said));
  announce(scanLine(o.scan, here) ?? said ?? (rows.length ? rows.map((r) => `${r.name}, Join`).join('. ') : w.looking));
  const out = [section('On this Wi-Fi', parts)];
  if (code.qr) {
    const box = el('div', 'code');
    box.append(code.qr);
    if (canScan()) {
      const scan = word('Scan its code', o.scanCode, { key: 'scan', icon: 'scan' });
      scan.classList.add('tall');
      box.append(scan);
    }
    out.push(
      section('Not in the list?', [
        quiet(canScan() ? 'Scan this with your other device.' : 'Scan this from your phone or tablet.'),
        box,
        ...scanSaid(o.scan, here),
      ]),
    );
  }
  return out;
}
/** Why Scan could not, in one line. */
const scanLine = (s: AddState['scan'], here: string): string | null =>
  !s ? null : s === 'refused' ? `This ${here} may not use the camera.` : `Could not join: ${s.why.replace(/\.$/, '')}.`;
/** Under the code: that line, and what to do about it. */
function scanSaid(s: AddState['scan'], here: string): HTMLElement[] {
  const line = scanLine(s, here);
  if (!line) return [];
  if (s !== 'refused') return [told(line)];
  return [
    told(line),
    quiet('Turn on Camera, then come back. Or scan this code with your other device.'),
    ...settingsButton(),
  ];
}
const blank = (text: string): HTMLElement => quiet(text, 'plede noc');

/** Under the list: a name being changed, what ended, or what to do. */
function hintOf(w: Extract<ReturnType<typeof onWifi>, { kind: 'look' }>, said: string | null): HTMLElement {
  if (renaming) {
    const d = el('div', 'hint rn');
    const line = el('span', 'vh', nameSaid());
    line.setAttribute('role', 'status');
    d.append(nameField(line), penButton(), line);
    return d;
  }
  if (said) {
    const p = told(said);
    p.classList.add('hint');
    return p;
  }
  if (w.twin) {
    const d = el('div', 'hint twin');
    d.append(
      el('span', null, w.hint),
      word('Rename this one', startRename, { key: 'pen', label: `Rename this ${hereSaid()}` }),
    );
    return d;
  }
  const p = way(w.hint);
  if (w.seen) p.append(el('span', 'seen', w.seen));
  return p;
}

/** The other device has no app yet: where to have it. The address is the link's text, as it is opened there, not here. */
function noApp(): HTMLElement {
  const p = quiet('Open ');
  const a = el('a', null, APP_PAGE.replace(/^https:\/\/|\/$/g, ''));
  a.href = APP_PAGE;
  a.target = '_blank';
  a.rel = 'noopener';
  p.append(a, ' on it.');
  return section('No app on your other device?', [p]);
}

/** Add's words: Health first, then devices; a website can only scan. */
export function addWords(o: AddState): HTMLElement[] {
  const out = healthPart(o.allow);
  if (shell) return [...out, ...wifiParts(o), noApp()];
  const words: Node[] = [];
  if (o.camera === false) {
    const why = `This ${noCamera()} has no camera, so this website cannot join.`;
    announce(why);
    words.push(big(why), ...instead(o.files()));
  } else {
    if (o.said) words.push(told(o.said));
    const scan = word('Scan its code', o.scanPage, { icon: 'scan' });
    scan.classList.add('go');
    words.push(
      big('Join the app on your other device.'),
      quiet('It shows a code, and this website scans it. Another website has no code to show.'),
      buttons(scan),
    );
    announce(o.said ?? 'Join the app on your other device.');
  }
  // with no camera nothing can be joined from here, app or not
  return [...out, section('', words), ...(o.camera === false ? [] : [noApp()])];
}

// ---------- a question ----------
/** One moment: one sentence, the number if there is one, this device and the other, and the answer. */
export function questionWords(q: Question): HTMLElement {
  const col = el('div', 'q');
  col.append(el('p', 'ask1', q.line));
  if (q.number) {
    const n = el('p', 'num', q.number);
    n.setAttribute('aria-label', [...q.number.replaceAll(' ', '')].join(' '));
    n.setAttribute('role', 'img');
    col.append(n);
  }
  const ends = el('div', 'ends');
  ends.setAttribute('aria-hidden', 'true');
  ends.append(
    el('i', q.mine ? 'yes' : null),
    el('i', q.theirs ? 'yes' : null),
    el('span', null, deviceName()),
    el('span', null, q.name),
  );
  col.append(ends);
  const byCode = !!joinNow().attempt;
  const answers = el('div', 'yn');
  if (q.yes) {
    // in the press itself: a browser's window for the join opens only there
    const yes = word(q.yes.text, byCode ? joinYes : nearbyYes, { key: 'yes', label: q.yes.label });
    yes.classList.add('go');
    answers.append(yes);
  }
  if (q.no) answers.append(word(q.no, byCode ? joinNo : nearbyNo, { key: 'no' }));
  col.append(answers);
  if (q.foot) col.append(quiet(q.foot));
  announce(`${q.title} ${q.line}${q.number ? ` ${[...q.number.replaceAll(' ', '')].join(' ')}` : ''}`);
  return col;
}

// ---------- the website's camera ----------
export interface CameraPage {
  box: HTMLElement;
  /** let the camera go, and take the page away */
  close(): void;
}
/** Open the camera over the page. `read`: a code was taken; `back`: Cancel; `failed`: it cannot go on. */
export function cameraPage(o: {
  read(): void;
  back(): void;
  failed(err: unknown): void;
  files(): HTMLElement[];
}): CameraPage {
  const box = el('div', 'cam');
  const video = el('video');
  video.setAttribute('aria-hidden', 'true');
  const frame = el('div', 'vf');
  frame.append(video, el('i'), el('i'), el('i'), el('i'));
  const status = el('p', 'cm');
  status.setAttribute('role', 'status');
  const cancel = (text: string): HTMLButtonElement => {
    const b = word(text, o.back, { key: 'cancel' });
    b.classList.add('cc');
    return b;
  };
  const computer = noCamera() === 'computer';
  box.append(
    el('p', 'sbig', WAY),
    el('p', null, computer ? 'Hold the code there up to this computer’s camera.' : 'Point this at the code there.'),
    frame,
    status,
    cancel('Cancel'),
  );
  const ended = (title: string, then: string): void => {
    box.replaceChildren(
      el('p', 'sbig', title),
      ...(then ? [el('p', null, then)] : []),
      ...instead(o.files()),
      cancel('Back'),
    );
    announce(title);
    box.querySelector<HTMLElement>('.cc')?.focus({ preventScroll: true });
  };
  const say = (s: Scan, why?: unknown): void => {
    if (s === 'read') o.read();
    else if (s === 'failed') o.failed(why);
    else if (s === 'refused')
      ended(
        'This website may not use the camera.',
        'Allow it in the browser’s settings for this website, then come back.',
      );
    else if (s === 'no-camera') ended(`This ${noCamera()} has no camera, so this website cannot join.`, '');
    else if (s === 'not-ours') {
      status.replaceChildren(el('b', null, NOT_OURS.big), ` ${NOT_OURS.say}`);
    }
  };
  let stop: () => void = () => undefined;
  const page: CameraPage = {
    box,
    close: () => {
      stop();
      box.remove();
    },
  };
  // started once the page stands, so that what it says first has somewhere to go
  queueMicrotask(() => {
    if (!box.isConnected) return;
    try {
      stop = scanHere(video, say);
    } catch (err) {
      fail('open the camera', err);
    }
  });
  return page;
}
