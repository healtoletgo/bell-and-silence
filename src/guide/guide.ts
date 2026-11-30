// The style guide's script: every specimen is drawn by the app's own code and styled by the app's
// own stylesheet, so the guide shows what the app is, not a copy of it. The tokens and the census
// come from the stylesheet at build time (scripts/guide-data.ts).
import './env.ts';
import data from 'virtual:guide-data';
import { el } from '../dom.ts';
import { ICONS, type IconName, iconButton } from '../icons.ts';
import { fmtLen } from '../score/index.ts';
import { renderList, type Section } from '../studio/catalog.ts';
import { glyphEl } from '../studio/notation.ts';
import { seg, sheetHead, stepper } from '../studio/sheet.ts';

const $$ = (sel: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(sel)];
const slot = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-demo="${name}"]`);
const html = (s: string): HTMLElement => {
  const t = document.createElement('template');
  t.innerHTML = s.trim();
  return t.content.firstElementChild as HTMLElement;
};
const noop = (): void => {};

// ---------- views ----------
function route(): void {
  const want = location.hash.slice(1) || 'overview';
  const views = $$('[data-view]');
  const has = views.some((v) => v.dataset['view'] === want);
  for (const v of views) v.hidden = v.dataset['view'] !== (has ? want : 'overview');
  for (const a of $$('.gnav a'))
    a.setAttribute('aria-current', String(a.getAttribute('href') === `#${has ? want : 'overview'}`));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

// ---------- colour ----------
const USE: Record<string, string> = {
  '--forest': 'Brand. The darker leaf of the mark; the light theme’s primary button.',
  '--sagebrand': 'Brand. The lighter leaf; the light theme’s sage.',
  '--leaf': 'Brand. Score boxes (tinted 20%, 38% when selected), the dark theme’s primary button.',
  '--gilded': 'Brand. The sun in the mark and the player.',
  '--plum': 'Brand. Reserved; no rule uses it.',
  '--sand': 'Brand. The dark theme’s ink.',
  '--cloud': 'Brand. The light theme’s page.',
  '--bg': 'The page behind everything.',
  '--surface': 'Sheets, glyph discs, sticky catalog titles in sheets.',
  '--sunk': 'Wells below the surface (a bell’s pictures).',
  '--ink': 'Text, and the toast’s ground.',
  '--muted': 'Secondary text: notes, stamps, section titles, hints.',
  '--line': 'Rules between rows, control borders, slider tracks.',
  '--accent': 'Gilded accent: bell glyphs, the changed dot, undo arrows, hover on names.',
  '--accent-ink': 'Text on accent.',
  '--sage': 'The timeline’s colour: selection, the grip, sheet icons, stepper icons.',
  '--sage-ink': 'Text and icons on the primary buttons.',
  '--button': 'Primary buttons: Play, +, Pause.',
  '--verdigris': 'A second voice in a bell’s pictures.',
  '--warn': 'Delete, and a score that does not fit.',
  '--scope': 'The ground of a bell’s pictures.',
  '--halo': 'Hover halo behind secondary icons.',
  '--leafL': 'The mark’s left leaf, per theme.',
  '--leafR': 'The mark’s right leaf, per theme.',
  '--hill1': 'Home’s hills, far.',
  '--hill2': 'Home’s hills, middle.',
  '--hill3': 'Home’s hills, near.',
  '--sky1': 'The player’s sky, top.',
  '--sky2': 'The player’s sky, bottom.',
};
function colours(): void {
  const box = slot('tokens');
  if (!box) return;
  for (const t of data.tokens) {
    if (!/^(#|rgb)/.test(t.dark)) continue;
    const card = el('div', 'swatch');
    const chips = el('div', 'chips');
    for (const [theme, v] of [
      ['Dark', t.dark],
      ['Light', t.light],
    ] as const) {
      const c = el('div', 'chip');
      c.style.background = v;
      c.title = `${theme}: ${v}`;
      c.appendChild(el('span', null, theme === 'Dark' ? 'D' : 'L'));
      chips.appendChild(c);
    }
    const use = USE[t.name];
    card.append(
      chips,
      el('code', 'tname', t.name),
      el('span', 'tval', t.dark === t.light ? t.dark : `${t.dark} · ${t.light}`),
      el('p', use ? 'tuse' : 'tuse missing', use ?? 'No stated use.'),
    );
    box.appendChild(card);
  }
  const fonts = slot('fonts');
  if (fonts)
    for (const t of data.tokens.filter((x) => x.name.startsWith('--f-'))) {
      const row = el('div', 'fontrow');
      const sample = el('span', 'fsample', 'Bell & Silence 0m:30s · 2h');
      sample.style.fontFamily = t.dark;
      row.append(el('code', 'tname', t.name), sample, el('span', 'tval', t.dark));
      fonts.appendChild(row);
    }
}

// ---------- type: each style is set in its real place, then measured ----------
const TYPE: readonly (readonly [string, string, string])[] = [
  [
    'Wordmark',
    '<header class="hhead g-flat"><h1 class="logo"><span class="wordmark"><span class="wm">BELL <b>&amp;</b> SILENCE</span><span class="sub">Meditation timer</span></span></h1></header>',
    '.wm',
  ],
  ['Score title', '<header class="ehead"><div class="shead"><h3>Work and rest</h3></div></header>', 'h3'],
  ['Fixed length', '<span class="lenfixed">120<span class="u">m</span></span>', '.lenfixed'],
  ['Sheet title', '<div class="shead"><h3>Focus and rest</h3></div>', 'h3'],
  [
    'Bell screen name',
    '<main class="room g-flat"><div class="roominner"><h1 id="g-bellName" class="g-bellname">Breath</h1></div></main>',
    'h1',
  ],
  [
    'Home row name',
    '<div class="clist roomy"><button class="citem"><span class="ctext"><span class="cname">Body scan</span></span></button></div>',
    '.cname',
  ],
  [
    'Catalog row name',
    '<div class="clist"><button class="citem"><span class="ctext"><span class="cname">Opening bells</span></span></button></div>',
    '.cname',
  ],
  [
    'Row notes',
    '<div class="clist"><button class="citem"><span class="ctext"><span class="cnotes">Three bells, six seconds apart, to begin.</span></span></button></div>',
    '.cnotes',
  ],
  [
    'Row length',
    '<div class="clist"><button class="citem"><span class="clen">20<span class="u">m</span></span></button></div>',
    '.clen',
  ],
  ['Section title', '<div class="clist"><h4 class="csec">Practices</h4></div>', '.csec'],
  [
    'Timeline name',
    '<div class="nrow g-flat"><span class="ann"><span class="nname">Awakening</span></span></div>',
    '.nname',
  ],
  ['Timeline length', '<div class="nrow g-flat"><span class="ann">25<span class="u">m</span></span></div>', '.ann'],
  ['Clock stamp', '<div class="g-rel"><div class="stamp g-flat">0:30</div></div>', '.stamp'],
  ['Box name', '<div class="g-rel"><div class="boxname g-flat">Focus and rest</div></div>', '.boxname'],
  ['Repeat badge', '<div class="g-rel"><div class="replabel g-flat">4×</div></div>', '.replabel'],
  ['Property label', '<div class="prop"><div class="ph"><span class="pl">Length</span></div></div>', '.pl'],
  ['Property value', '<div class="prop"><div class="ph"><span class="val">Plays 4 times</span></div></div>', '.val'],
  ['Hint', '<p class="hint">Takes whatever time is left.</p>', '.hint'],
  ['Text button', '<button class="quiet">Make a related bell</button>', '.quiet'],
  ['Player title', '<section class="player g-flat"><div class="pname g-flat">Sit</div></section>', '.pname'],
  [
    'Player next',
    '<section class="player g-flat"><div class="pnext g-flat">Next: Earth · 4:12</div></section>',
    '.pnext',
  ],
];
function type(): void {
  const box = slot('type');
  if (!box) return;
  for (const [name, markup, sel] of TYPE) {
    const row = el('div', 'typerow');
    const stage = el('div', 'typestage');
    stage.appendChild(html(markup));
    row.append(el('span', 'tlabel', name), stage, el('code', 'tmeta', ''));
    box.appendChild(row);
    const n = stage.querySelector<HTMLElement>(sel);
    const meta = row.querySelector('.tmeta');
    if (!n || !meta) continue;
    const cs = getComputedStyle(n);
    const fam = cs.fontFamily.split(',')[0]?.replace(/"/g, '') ?? '';
    meta.textContent = `${fam} ${cs.fontWeight} · ${cs.fontSize}${cs.fontStyle === 'italic' ? ' italic' : ''}${cs.textTransform === 'uppercase' ? ' caps' : ''}${cs.letterSpacing !== 'normal' ? ` · ${cs.letterSpacing}` : ''}`;
  }
}

// ---------- census ----------
function census(): void {
  const box = slot('census');
  if (!box) return;
  const C = data.census;
  const parts: [string, string, typeof C.fontSize][] = [
    [
      'Font sizes',
      'Every font-size the rules set. A scale has a handful of steps; each extra value is a decision someone made once.',
      C.fontSize,
    ],
    ['Font weights', 'Every font-weight the rules set.', C.fontWeight],
    ['Spacing', 'Every px value in padding, margin and gap.', C.space],
    ['Radii', 'Every border-radius.', C.radius],
    [
      'Durations',
      'Every transition and animation duration in the stylesheet. Scripted motion: slides 220 ms, sheets 260 ms.',
      C.duration,
    ],
    ['Stacking', 'Every z-index.', C.zIndex],
    ['Literal colours', 'Colours written outside the tokens. Each is a colour the themes cannot change.', C.literal],
    ['Mixed colours', 'Every color-mix: tints made from tokens on the spot.', C.mix],
  ];
  for (const [title, note, uses] of parts) {
    const sec = el('section', 'census');
    const total = uses.reduce((a, u) => a + u.count, 0);
    sec.append(el('h3', null, `${title} · ${uses.length} values, ${total} uses`), el('p', 'gnote', note));
    const bars = el('div', 'bars');
    const most = Math.max(1, ...uses.map((u) => u.count));
    for (const u of uses) {
      const b = el('div', 'bar');
      const fill = el('span', 'fill');
      fill.style.width = `${(100 * u.count) / most}%`;
      b.append(el('code', 'bv', u.value), fill, el('span', 'bc', String(u.count)));
      b.title = u.where.join('\n');
      bars.appendChild(b);
    }
    sec.appendChild(bars);
    box.appendChild(sec);
  }
  const stat = slot('cssstat');
  if (stat) stat.textContent = `${data.rules} rules in ${data.lines} lines of styles.css`;
}

// ---------- icons and glyphs ----------
function icons(): void {
  const box = slot('icons');
  if (box)
    for (const name of Object.keys(ICONS) as IconName[]) {
      const cell = el('div', 'iconcell');
      const big = el('span', 'ibig');
      big.innerHTML = ICONS[name];
      const sizes = el('span', 'isizes');
      for (const s of [16, 24, 32]) {
        const i = el('span', 'isz');
        i.innerHTML = ICONS[name];
        i.style.width = i.style.height = `${s}px`;
        sizes.appendChild(i);
      }
      cell.append(big, sizes, el('code', null, name));
      box.appendChild(cell);
    }
  const glyphs = slot('glyphs');
  if (glyphs)
    for (const [id, label, mod] of [
      ['bell:earth', 'Bell (every bell)', false],
      ['bell:earth', 'Bell, changed', true],
      ['silence:5', 'Silence', false],
      ['silence:fill', 'Silence that fills', false],
      ['text:quote', 'Text', false],
      ['image:mountains', 'Image', false],
      ['sound:yours', 'Sound', false],
      ['score:three-chimes', 'Piece', false],
      ['score:sit', 'Practice', false],
    ] as const) {
      const cell = el('div', 'glyphcell');
      cell.append(glyphEl(id, mod), el('span', null, label), el('code', null, id));
      glyphs.appendChild(cell);
    }
  const buttons = slot('buttons');
  if (buttons) {
    const prim = (icon: IconName, cls: string, label: string): HTMLElement => {
      const b = iconButton(icon, label, noop, cls);
      return figure(b, `${label} · .${cls} · 56 px`);
    };
    buttons.append(
      prim('play', 'play', 'Play'),
      prim('pause', 'play', 'Pause'),
      prim('plus', 'fab g-flat', 'Add'),
      figure(iconButton('back', 'Back', noop), 'Back · .iconbtn · 44 px'),
      figure(iconButton('close', 'Close', noop), 'Close · .iconbtn · 44 px'),
      figure(iconButton('copy', 'Duplicate', noop), 'Duplicate · .iconbtn'),
      figure(iconButton('save', 'Save', noop), 'Save as your own · .iconbtn'),
      figure(
        iconButton('undo', 'Back to how it was built', noop, 'iconbtn restore g-inprop'),
        'Undo a change · .restore · 32 px',
      ),
      figure(
        html(
          '<div class="grip g-flat"><svg viewBox="0 0 24 24"><g fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg></div>',
        ),
        'Grip · .grip · 44 px',
      ),
      figure(html('<button class="quiet">Make a related bell</button>'), 'Text action · .quiet'),
      figure(html('<button class="quiet danger">Delete</button>'), 'Destructive · .quiet.danger'),
      figure(html('<span class="g-dirtywrap">Sit<span class="dirty"></span></span>'), 'Changed · .dirty'),
    );
  }
}
function figure(node: HTMLElement, caption: string): HTMLElement {
  const f = el('figure', 'spec');
  const stage = el('div', 'specstage');
  stage.appendChild(node);
  f.append(stage, el('figcaption', null, caption));
  return f;
}

// ---------- components, from the app's own builders ----------
function components(): void {
  const list = slot('catalog');
  if (list) {
    list.appendChild(sheetHead(null, 'Add to the score'));
    const search = html('<input type="search" class="csearch" placeholder="Find by name or notes">');
    list.appendChild(search);
    const rows = el('div', 'clist');
    list.appendChild(rows);
    const all: Section[] = ['bell', 'silence', 'piece', 'practice', 'text', 'image', 'sound'];
    const draw = (): void => renderList(rows, { sections: all, tap: noop, query: (search as HTMLInputElement).value });
    search.addEventListener('input', draw);
    draw();
  }
  const home = slot('home');
  if (home) {
    const rows = el('div', 'clist roomy');
    home.appendChild(rows);
    renderList(rows, { sections: ['practice', 'piece', 'bell'], tap: noop });
  }
  const controls = slot('controls');
  if (controls) {
    let len = 25 * 60;
    const lenBox = el('div');
    const drawLen = (): void => {
      // the Duration pill: typed (20m, 5–10m, fill), − and + step it
      const inp = el('input', 'durin');
      inp.type = 'text';
      inp.value = fmtLen(len);
      inp.setAttribute('aria-label', 'Duration');
      lenBox.replaceChildren(
        stepper(
          inp,
          () => {
            len = Math.max(60, len - 60);
            drawLen();
          },
          () => {
            len += 60;
            drawLen();
          },
          ['Shorter', 'Longer'],
        ),
      );
    };
    drawLen();
    let n = 4;
    const countBox = el('div');
    const drawCount = (): void => {
      countBox.replaceChildren(
        stepper(
          el('span', 'count', `${n}×`),
          n > 1
            ? () => {
                n--;
                drawCount();
              }
            : null,
          () => {
            n++;
            drawCount();
          },
          ['Fewer times', 'More times'],
        ),
      );
    };
    drawCount();
    let form: 'exact' | 'between' | 'fill' = 'exact';
    const segBox = el('div');
    const drawSeg = (): void => {
      segBox.replaceChildren(
        seg(
          [
            ['Exactly', 'exact'],
            ['Between', 'between'],
            ['Fill', 'fill'],
          ] as const,
          form,
          (v) => {
            form = v;
            drawSeg();
          },
        ),
      );
    };
    drawSeg();
    const sw = html('<label class="switch"><input type="checkbox"><span>As many as fit</span></label>');
    const range = html('<input type="range" min="0" max="100" value="62">');
    controls.append(
      prop('Length', true, null, segBox, lenBox),
      prop('Repeat', false, 'Plays 4 times', countBox, sw),
      prop('Force', false, 'mf', range),
      prop('Name', true, null, html('<input type="text" value="Focus">')),
    );
  }
  const head = slot('sheethead');
  if (head)
    head.appendChild(sheetHead(glyphEl('score:three-chimes'), 'Opening bells', iconButton('play', 'Play', noop)));
  const acts = slot('actions');
  if (acts) {
    // More (…), open: what else can be done to it
    acts.appendChild(
      html(
        '<div class="menu g-static" role="menu" style="position:static"><button role="menuitem">Save as your own</button><button role="menuitem" disabled>Restore</button><button role="menuitem">Duplicate</button><button role="menuitem" class="danger">Delete</button></div>',
      ),
    );
  }
  const toast = slot('toast');
  if (toast)
    toast.appendChild(
      html('<div class="toast show g-static">Moved Earth. <button class="quiet toastaction">Undo</button></div>'),
    );
  const cont = slot('continue');
  if (cont)
    cont.appendChild(
      html(
        '<button class="continue"><span class="cname">Continue Work and rest</span><span class="clen">2<span class="u">h</span></span></button>',
      ),
    );
}
/** A property row as the sheet builds it: label, the undo arrow when changed, its value, its body. */
function prop(label: string, changed: boolean, value: string | null, ...body: HTMLElement[]): HTMLElement {
  const d = el('div', 'prop');
  const h = el('div', 'ph');
  h.appendChild(el('span', 'pl', label));
  if (changed) h.appendChild(iconButton('undo', 'Back to how it was built', noop, 'iconbtn restore'));
  if (value) h.appendChild(el('span', 'val', value));
  d.appendChild(h);
  const row = el('div', 'inline');
  row.append(...body);
  d.appendChild(row);
  return d;
}

// ---------- screens: the real app, staged ----------
function screens(): void {
  for (const f of $$('[data-stage]')) {
    const [w, h] = (f.dataset['size'] ?? '390x844').split('x').map(Number) as [number, number];
    const scale = Number(f.dataset['scale'] ?? '0.6');
    const frame = el('div', 'device');
    frame.style.width = `${w * scale}px`;
    frame.style.height = `${h * scale}px`;
    const ifr = document.createElement('iframe');
    ifr.src = `stage.html#${f.dataset['stage']}`;
    ifr.width = String(w);
    ifr.height = String(h);
    ifr.loading = 'lazy';
    ifr.title = f.dataset['caption'] ?? 'Screen';
    ifr.style.transform = `scale(${scale})`;
    frame.appendChild(ifr);
    f.prepend(frame);
  }
}

colours();
type();
census();
icons();
components();
screens();
route();
