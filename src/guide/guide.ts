// The style guide's script: every specimen is drawn by the app's own code and styled by the app's
// own stylesheet, so the guide shows what the app is, not a copy of it. The tokens and the census
// come from the stylesheet at build time (scripts/guide-data.ts).
import './env.ts';
import data from 'virtual:guide-data';
import { copyButton, el } from '../dom.ts';
import { ICONS, type IconName, iconButton } from '../icons.ts';
import { createNebulaRenderer, FAMILIES, type Nebula } from '../nebula/index.ts';
import * as K from '../score/index.ts';
import { renderList, type Section } from '../studio/catalog.ts';
import { glyphEl } from '../studio/notation.ts';
import { drawProps, sheetHead } from '../studio/sheet.ts';
import { S } from '../studio/store.ts';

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
  '--forest': 'Brand. The darker leaf of the mark; Day’s primary button.',
  '--sagebrand': 'Brand. The lighter leaf; Day’s sage.',
  '--leaf': 'Brand. Score boxes (tinted 20%, 38% when selected), Night’s primary button.',
  '--gilded': 'Brand. The sun in the mark and the player.',
  '--plum': 'Brand. Reserved; no rule uses it.',
  '--sand': 'Brand. Night’s ink.',
  '--cloud': 'Brand. Day’s page.',
  '--bg': 'The page behind everything.',
  '--surface': 'Sheets, glyph discs, sticky catalog titles in sheets.',
  '--sunk': 'Wells below the surface (a bell’s pictures).',
  '--ink': 'Text.',
  '--muted': 'Secondary text: notes, stamps, section titles, hints.',
  '--line': 'Rules between rows, control borders, slider tracks.',
  '--accent': 'Gilded accent: bell glyphs, the changed dot, hover on names.',
  '--accent-ink': 'Text on accent.',
  '--sage': 'The timeline’s colour: sheet icons, stepper icons, controls.',
  '--select': 'What is selected: lake blue, its own hue, apart from the green ink and the gold.',
  '--sage-ink': 'Text and icons on the primary buttons.',
  '--button': 'Primary buttons: Play, +, Pause.',
  '--verdigris': 'A second voice in a bell’s pictures; the check when something is copied.',
  '--card': 'What stands over the page: a message.',
  '--warn': 'Delete, and a score that does not fit.',
  '--sel-ground': 'Behind whatever is selected or chosen, under its sage ring or edge.',
  '--hover-ground': 'Behind a hovered control: neutral, neither a choice nor a change.',
  '--leafL': 'The mark’s left leaf, per theme.',
  '--leafR': 'The mark’s right leaf, per theme.',
  '--sky1': 'The player’s sky, top.',
  '--sky2': 'The player’s sky, bottom.',
};
function colours(): void {
  const box = slot('tokens');
  if (!box) return;
  for (const t of data.tokens) {
    if (!/^(#|rgb)/.test(t.night)) continue;
    const card = el('div', 'swatch');
    const chips = el('div', 'chips');
    for (const [theme, v] of [
      ['Night', t.night],
      ['Day', t.day],
    ] as const) {
      const c = el('div', 'chip');
      c.style.background = v;
      c.title = `${theme}: ${v}`;
      c.appendChild(el('span', null, theme === 'Night' ? 'N' : 'D'));
      chips.appendChild(c);
    }
    const use = USE[t.name];
    card.append(
      chips,
      el('code', 'tname', t.name),
      el('span', 'tval', t.night === t.day ? t.night : `${t.night} · ${t.day}`),
      el('p', use ? 'tuse' : 'tuse missing', use ?? 'No stated use.'),
    );
    box.appendChild(card);
  }
  const fonts = slot('fonts');
  if (fonts)
    for (const t of data.tokens.filter((x) => x.name.startsWith('--f-'))) {
      const row = el('div', 'fontrow');
      const sample = el('span', 'fsample', 'Bell & Silence 0m:30s · 2h');
      sample.style.fontFamily = t.night;
      row.append(el('code', 'tname', t.name), sample, el('span', 'tval', t.night));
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
  ['Score title', '<header class="ehead"><div class="shead"><h3>Loving-kindness</h3></div></header>', 'h3'],
  ['Fixed duration', '<span class="lenfixed">120<span class="u">m</span></span>', '.lenfixed'],
  ['Sheet title', '<div class="shead"><h3>Focus and rest</h3></div>', 'h3'],
  [
    'Home row name',
    '<div class="clist roomy"><button class="citem"><span class="ctext"><span class="cname">Breathe</span></span></button></div>',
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
    'Row duration',
    '<div class="clist"><button class="citem"><span class="clen">20<span class="u">m</span></span></button></div>',
    '.clen',
  ],
  ['Section title', '<div class="clist"><h4 class="csec">Practices</h4></div>', '.csec'],
  [
    'Timeline name',
    '<div class="nrow g-flat"><span class="ann"><span class="nname">Awakening</span></span></div>',
    '.nname',
  ],
  ['Timeline duration', '<div class="nrow g-flat"><span class="ann">25<span class="u">m</span></span></div>', '.ann'],
  ['Clock stamp', '<div class="g-rel"><div class="stamp g-flat">0:30</div></div>', '.stamp'],
  ['Box name', '<div class="g-rel"><div class="boxname g-flat">Focus and rest</div></div>', '.boxname'],
  ['Repeat badge', '<div class="g-rel"><div class="replabel g-flat">4×</div></div>', '.replabel'],
  ['Property label', '<div class="prop"><div class="ph"><span class="pl">Duration</span></div></div>', '.pl'],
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
      figure(
        copyButton('Copy', async () => 'Bell & Silence'),
        'Copy, to the clipboard: a check once it is there · copyButton',
      ),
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
  // a practice of the guide's own (its store is in memory), its Duration changed so its dot shows;
  // its properties drawn by the sheet's own code
  const sit = K.instantiate(S, 'score:sit');
  K.set(S, sit, 'duration', { min: 25 * 60, max: 25 * 60 });
  const controls = slot('controls');
  if (controls) {
    const draw = (): void => {
      controls.replaceChildren();
      drawProps(sit, [], controls, (fn) => {
        fn(sit);
        draw();
      });
    };
    draw();
  }
  const head = slot('sheethead');
  if (head) head.appendChild(sheetHead(glyphEl(sit), K.displayName(S, sit), iconButton('play', 'Play', noop)));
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
      html(
        `<div class="toast g-static"><div class="tcard"><p class="twords">Moved Earth.</p><button class="tact">Undo</button><button class="iconbtn tclose" aria-label="Close">${ICONS.close}</button></div><div class="tcard failure"><div class="twords"><p class="thead">Could not export everything</p><p>The disk is full.</p></div><button class="iconbtn tclose" aria-label="Close">${ICONS.close}</button><div class="tfoot"><button class="iconbtn" aria-label="Copy the details">${ICONS.copy}</button><button class="tact">Report</button><button class="tact">Undo</button></div></div></div>`,
      ),
    );
  const cont = slot('continue');
  if (cont)
    cont.appendChild(
      html(
        '<button class="continue"><span class="cname">Continue Loving-kindness</span><span class="clen">15<span class="u">m</span></span></button>',
      ),
    );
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

// ---------- nebulae: the families, and an explorer with every dial ----------
type Family = keyof typeof FAMILIES;
function nebulae(): void {
  const grid = slot('nebula-families');
  const box = slot('nebula-explorer');
  const said = slot('nebula-backend');
  if (!grid || !box || !said) return;
  const r = createNebulaRenderer();
  said.textContent =
    r.backend() === 'webgl2'
      ? 'Drawn here by WebGL2, as in the player. The breath swells them; time moves their texture.'
      : `This browser cannot draw nebulae (${r.problem?.message ?? 'it has no WebGL2'}); Space shows soft fields of colour instead.`;
  if (r.backend() !== 'webgl2') return;
  const dpr = devicePixelRatio;
  const canvas = (w: number, h: number): CanvasRenderingContext2D | null => {
    const c = document.createElement('canvas');
    c.width = w * dpr;
    c.height = h * dpr;
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    const g = c.getContext('2d');
    g?.scale(dpr, dpr);
    return g;
  };
  let seed = 1;
  // the families, each at the explorer's seed
  const cells = (Object.keys(FAMILIES) as Family[]).map((name) => {
    const fig = el('figure');
    const g = canvas(220, 140);
    if (g) fig.appendChild(g.canvas);
    const pick = el('button', 'quiet', name);
    pick.type = 'button';
    pick.addEventListener('click', () => {
      family.value = name;
      rebuild();
    });
    fig.appendChild(el('figcaption')).appendChild(pick);
    grid.appendChild(fig);
    return { name, g };
  });
  // the explorer: a family, a seed, and every dial of the nebula it makes
  const big = canvas(560, 340);
  const controls = el('div', 'nebdials');
  const family = el('select');
  for (const name of Object.keys(FAMILIES)) family.appendChild(new Option(name, name));
  const seedField = el('input');
  Object.assign(seedField, { type: 'number', min: '1', step: '1', value: '1' });
  seedField.setAttribute('aria-label', 'Seed');
  const another = el('button', 'quiet', 'Another seed');
  another.type = 'button';
  const row = (label: string, ...kids: HTMLElement[]): void => {
    const l = el('label', 'nebrow');
    l.append(el('span', null, label), ...kids);
    controls.appendChild(l);
  };
  row('Family', family);
  row('Seed', seedField, another);
  /** dial name, read from and written to a nebula, with its range */
  const DIALS: [string, number, number, (n: Nebula) => number, (n: Nebula, v: number) => Nebula][] = [
    ['Size', 0.1, 0.9, (n) => n.place.size, (n, v) => ({ ...n, place: { ...n.place, size: v } })],
    ['Aspect', 0.4, 3, (n) => n.place.aspect, (n, v) => ({ ...n, place: { ...n.place, aspect: v } })],
    ['Turn', -3.14, 3.14, (n) => n.place.angle, (n, v) => ({ ...n, place: { ...n.place, angle: v } })],
    ['Warp', 0, 1.5, (n) => n.turbulence.warp, (n, v) => ({ ...n, turbulence: { ...n.turbulence, warp: v } })],
    ['Clumps', 0, 1, (n) => n.turbulence.broad, (n, v) => ({ ...n, turbulence: { ...n.turbulence, broad: v } })],
    ['Grain', 0, 1, (n) => n.turbulence.fine, (n, v) => ({ ...n, turbulence: { ...n.turbulence, fine: v } })],
    ['Strands', 0, 1, (n) => n.turbulence.strands, (n, v) => ({ ...n, turbulence: { ...n.turbulence, strands: v } })],
    ['Glow', 0, 2, (n) => n.colour.glow, (n, v) => ({ ...n, colour: { ...n.colour, glow: v } })],
    ['Absorption', 0, 4, (n) => n.colour.absorption, (n, v) => ({ ...n, colour: { ...n.colour, absorption: v } })],
    ['Core', 0, 2, (n) => n.colour.core, (n, v) => ({ ...n, colour: { ...n.colour, core: v } })],
    ['Breathing', 0, 1, (n) => n.motion.breathing, (n, v) => ({ ...n, motion: { ...n.motion, breathing: v } })],
    ['Evolution', 0, 0.3, (n) => n.motion.evolution, (n, v) => ({ ...n, motion: { ...n.motion, evolution: v } })],
    ['Drift', 0, 0.3, (n) => n.motion.drift, (n, v) => ({ ...n, motion: { ...n.motion, drift: v } })],
  ];
  const sliders = DIALS.map(([label, min, max]) => {
    const input = el('input');
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step: String((max - min) / 200) });
    const shown = el('output');
    input.addEventListener('input', () => {
      shown.textContent = Number(input.value).toFixed(2);
    });
    row(label, input, shown);
    return { input, shown };
  });
  box.append(controls);
  if (big) box.appendChild(big.canvas);
  let base: Nebula = FAMILIES['Diffuse Cloud'](1);
  /** the family at this seed, its dials set to its own values */
  function rebuild(): void {
    seed = Math.max(1, Math.round(Number(seedField.value)) || 1);
    base = FAMILIES[family.value as Family](seed);
    DIALS.forEach(([, , , read], i) => {
      const s = sliders[i];
      if (!s) return;
      s.input.value = String(read(base));
      s.shown.textContent = read(base).toFixed(2);
    });
  }
  const current = (): Nebula =>
    DIALS.reduce((n, [, , , , write], i) => write(n, Number(sliders[i]?.input.value ?? 0)), base);
  family.addEventListener('change', rebuild);
  seedField.addEventListener('change', rebuild);
  another.addEventListener('click', () => {
    seedField.value = String(seed + 1);
    rebuild();
  });
  rebuild();
  const t0 = performance.now();
  const draw = (g: CanvasRenderingContext2D, n: Nebula, W: number, H: number, now: number): void => {
    const breath = 0.5 + 0.5 * Math.sin((now - t0) / 1600);
    g.fillStyle = '#05060d';
    g.fillRect(0, 0, W, H);
    // the shared canvas comes back each time: drawn at once, before the next render
    const c = r.render([n], { time: now / 1000, breath, W, H, still: false });
    if (c) g.drawImage(c, 0, 0, W, H);
  };
  const frame = (now: number): void => {
    // only while the view is shown
    if (!box.closest('[data-view]')?.hasAttribute('hidden')) {
      for (const c of cells) if (c.g) draw(c.g, FAMILIES[c.name](seed), 220, 140, now);
      if (big) draw(big, current(), 560, 340, now);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

colours();
type();
census();
icons();
components();
screens();
nebulae();
route();
